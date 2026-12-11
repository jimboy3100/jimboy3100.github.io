//! A bounded FIFO for one relay connection. Snapshot admission is atomic;
//! regular traffic has its own budget but shares the same wire order.
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use tokio::sync::Notify;
use tokio_tungstenite::tungstenite::Message;

struct Queue {
    frames: VecDeque<(Message, bool)>,
    live: usize,
    snapshots: usize,
    closed: bool,
    sealed: bool,
}

struct Shared {
    queue: Mutex<Queue>,
    ready: Notify,
    closed: Notify,
    live_cap: usize,
    snapshot_cap: usize,
}

#[derive(Clone)]
pub(super) struct OutboundTx(Arc<Shared>);

pub(super) struct OutboundRx(OutboundTx);

pub(super) fn channel(live_cap: usize, snapshot_cap: usize) -> (OutboundTx, OutboundRx) {
    let tx = OutboundTx(Arc::new(Shared {
        queue: Mutex::new(Queue {
            frames: VecDeque::new(),
            live: 0,
            snapshots: 0,
            closed: false,
            sealed: false,
        }),
        ready: Notify::new(),
        closed: Notify::new(),
        live_cap,
        snapshot_cap,
    }));
    (tx.clone(), OutboundRx(tx))
}

// Only an ordinary, complete base position is replaceable here. Extended
// Multibox records, snapshots, metadata and every event form FIFO barriers.
fn position_pid(message: &Message) -> Option<u32> {
    match message {
        Message::Binary(b) if b.len() == 17 && b[0] == 30 =>
            Some(u32::from_le_bytes([b[1], b[2], b[3], b[4]])),
        _ => None,
    }
}

impl OutboundTx {
    fn close_locked(&self, q: &mut Queue) {
        if !q.closed {
            q.closed = true;
            q.sealed = true;
            q.frames.clear();
            q.live = 0;
            q.snapshots = 0;
            self.0.ready.notify_one();
            self.0.closed.notify_one();
        }
    }

    pub(super) fn close(&self) {
        let mut q = self.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        self.close_locked(&mut q);
    }

    pub(super) async fn wait_closed(&self) {
        loop {
            if self.0.queue.lock().unwrap_or_else(|e| e.into_inner()).sealed {
                return;
            }
            self.0.closed.notified().await;
        }
    }

    pub(super) fn try_send(&self, message: Message) -> Result<(), ()> {
        let mut q = self.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        if q.sealed { return Err(()); }
        if q.live >= self.0.live_cap {
            let mut replace = None;
            if let Some(pid) = position_pid(&message) {
                for (i, (pending, snapshot)) in q.frames.iter().enumerate().rev() {
                    if *snapshot { break; }
                    match position_pid(pending) {
                        Some(old) if old == pid => { replace = Some(i); break; }
                        Some(_) => {},
                        None => break,
                    }
                }
            }
            if let Some(i) = replace {
                q.frames.remove(i);
                q.live -= 1;
            } else {
                // No safe replacement: explicit connection recovery rather
                // than silent loss of ordered data.
                self.close_locked(&mut q);
                return Err(());
            }
        }
        q.frames.push_back((message, false));
        q.live += 1;
        drop(q);
        self.0.ready.notify_one();
        Ok(())
    }

    pub(super) fn try_send_snapshot(&self, messages: Vec<Message>) -> Result<(), ()> {
        let mut q = self.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        if q.sealed { return Err(()); }
        if messages.len() > self.0.snapshot_cap.saturating_sub(q.snapshots) {
            self.close_locked(&mut q);
            return Err(());
        }
        q.snapshots += messages.len();
        q.frames.extend(messages.into_iter().map(|message| (message, true)));
        drop(q);
        self.0.ready.notify_one();
        Ok(())
    }
}

impl OutboundRx {
    // Match Tokio receiver close semantics for the supervised shutdown owner:
    // stop new admission but retain queued records for its bounded drain.
    pub(super) fn close(&mut self) {
        let mut q = self.0.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        q.sealed = true;
        self.0.0.ready.notify_one();
        self.0.0.closed.notify_one();
    }

    pub(super) async fn recv(&mut self) -> Option<Message> {
        loop {
            {
                let mut q = self.0.0.queue.lock().unwrap_or_else(|e| e.into_inner());
                if q.closed { return None; }
                if let Some((message, snapshot)) = q.frames.pop_front() {
                    if snapshot { q.snapshots -= 1; } else { q.live -= 1; }
                    return Some(message);
                }
                if q.sealed { return None; }
            }
            self.0.0.ready.notified().await;
        }
    }
}

impl Drop for OutboundRx {
    fn drop(&mut self) {
        self.0.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use bytes::Bytes;

    fn frame(op: u8) -> Message { Message::Binary(Bytes::from(vec![op])) }
    fn pos(id: u32, value: u8) -> Message {
        let mut b = vec![0; 17];
        b[0] = 30;
        b[1..5].copy_from_slice(&id.to_le_bytes());
        b[5] = value;
        Message::Binary(Bytes::from(b))
    }

    #[tokio::test]
    async fn ordered_snapshot_and_position_replacement() {
        let (tx, mut rx) = channel(2, 4);
        tx.try_send(frame(1)).unwrap();
        tx.try_send_snapshot(vec![frame(20), frame(16), frame(46)]).unwrap();
        tx.try_send(pos(7, 1)).unwrap();
        tx.try_send(pos(7, 2)).unwrap();
        for expected in [frame(1), frame(20), frame(16), frame(46), pos(7, 2)] {
            assert_eq!(rx.recv().await, Some(expected));
        }
    }

    #[tokio::test]
    async fn receiver_close_preserves_accepted_records_for_shutdown_drain() {
        let (tx, mut rx) = channel(2, 4);
        tx.try_send(frame(1)).unwrap();
        tx.try_send_snapshot(vec![frame(20), frame(16)]).unwrap();
        rx.close();
        assert!(tx.try_send(frame(100)).is_err());
        assert!(tx.try_send_snapshot(vec![frame(46)]).is_err());
        for expected in [frame(1), frame(20), frame(16)] {
            assert_eq!(rx.recv().await, Some(expected));
        }
        assert!(rx.recv().await.is_none());
    }

    #[tokio::test]
    async fn overflow_requires_recovery_without_crossing_barriers() {
        let (tx, mut rx) = channel(2, 3);
        tx.try_send(pos(7, 1)).unwrap();
        tx.try_send(frame(12)).unwrap();
        assert!(tx.try_send(pos(7, 2)).is_err());
        tx.wait_closed().await;
        assert!(rx.recv().await.is_none());
        let (tx, mut rx) = channel(2, 3);
        tx.try_send_snapshot(vec![frame(20), frame(30), frame(16)]).unwrap();
        assert!(tx.try_send_snapshot(vec![frame(46)]).is_err());
        assert!(rx.recv().await.is_none());
    }
}
