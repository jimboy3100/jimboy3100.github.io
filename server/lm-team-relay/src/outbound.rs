//! A bounded FIFO for one relay connection. Snapshot admission is atomic;
//! regular traffic has its own budget but shares the same wire order.
use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use tokio::sync::Notify;
use tokio_tungstenite::tungstenite::Message;

#[derive(Default)]
pub(super) struct QueueMetrics {
    live_pressure: AtomicU64,
    position_coalesced: AtomicU64,
    live_overflow_position: AtomicU64,
    live_overflow_ordered: AtomicU64,
    live_closed_rejections: AtomicU64,
    snapshot_batches_admitted: AtomicU64,
    snapshot_frames_admitted: AtomicU64,
    snapshot_batches_rejected: AtomicU64,
    snapshot_frames_rejected: AtomicU64,
    snapshot_overflow_recovery: AtomicU64,
    snapshot_batches_dequeued: AtomicU64,
    snapshot_frames_dequeued: AtomicU64,
    snapshot_batches_abandoned: AtomicU64,
    discarded_live_frames: AtomicU64,
    discarded_snapshot_frames: AtomicU64,
    peak_live_frames: AtomicU64,
    peak_snapshot_frames: AtomicU64,
    peak_total_frames: AtomicU64,
}

#[derive(Clone, Copy)]
pub(super) struct QueueSnapshot {
    pub(super) live_pressure: u64,
    pub(super) position_coalesced: u64,
    pub(super) live_overflow_position: u64,
    pub(super) live_overflow_ordered: u64,
    pub(super) live_closed_rejections: u64,
    pub(super) snapshot_batches_admitted: u64,
    pub(super) snapshot_frames_admitted: u64,
    pub(super) snapshot_batches_rejected: u64,
    pub(super) snapshot_frames_rejected: u64,
    pub(super) snapshot_overflow_recovery: u64,
    pub(super) snapshot_batches_dequeued: u64,
    pub(super) snapshot_frames_dequeued: u64,
    pub(super) snapshot_batches_abandoned: u64,
    pub(super) discarded_live_frames: u64,
    pub(super) discarded_snapshot_frames: u64,
    pub(super) peak_live_frames: u64,
    pub(super) peak_snapshot_frames: u64,
    pub(super) peak_total_frames: u64,
}

impl QueueMetrics {
    pub(super) fn snapshot(&self) -> QueueSnapshot {
        QueueSnapshot {
            live_pressure: self.live_pressure.load(Ordering::Relaxed),
            position_coalesced: self.position_coalesced.load(Ordering::Relaxed),
            live_overflow_position: self.live_overflow_position.load(Ordering::Relaxed),
            live_overflow_ordered: self.live_overflow_ordered.load(Ordering::Relaxed),
            live_closed_rejections: self.live_closed_rejections.load(Ordering::Relaxed),
            snapshot_batches_admitted: self.snapshot_batches_admitted.load(Ordering::Relaxed),
            snapshot_frames_admitted: self.snapshot_frames_admitted.load(Ordering::Relaxed),
            snapshot_batches_rejected: self.snapshot_batches_rejected.load(Ordering::Relaxed),
            snapshot_frames_rejected: self.snapshot_frames_rejected.load(Ordering::Relaxed),
            snapshot_overflow_recovery: self.snapshot_overflow_recovery.load(Ordering::Relaxed),
            snapshot_batches_dequeued: self.snapshot_batches_dequeued.load(Ordering::Relaxed),
            snapshot_frames_dequeued: self.snapshot_frames_dequeued.load(Ordering::Relaxed),
            snapshot_batches_abandoned: self.snapshot_batches_abandoned.load(Ordering::Relaxed),
            discarded_live_frames: self.discarded_live_frames.load(Ordering::Relaxed),
            discarded_snapshot_frames: self.discarded_snapshot_frames.load(Ordering::Relaxed),
            peak_live_frames: self.peak_live_frames.load(Ordering::Relaxed),
            peak_snapshot_frames: self.peak_snapshot_frames.load(Ordering::Relaxed),
            peak_total_frames: self.peak_total_frames.load(Ordering::Relaxed),
        }
    }
}

impl QueueSnapshot {
    pub(super) fn json(&self) -> String {
        format!(
            "{{\"live_pressure\":{},\"position_coalesced\":{},\"live_overflow_position\":{},\"live_overflow_ordered\":{},\"live_closed_rejections\":{},\"snapshot_batches_admitted\":{},\"snapshot_frames_admitted\":{},\"snapshot_batches_rejected\":{},\"snapshot_frames_rejected\":{},\"snapshot_overflow_recovery\":{},\"snapshot_batches_dequeued\":{},\"snapshot_frames_dequeued\":{},\"snapshot_batches_abandoned\":{},\"discarded_live_frames\":{},\"discarded_snapshot_frames\":{},\"peak_live_frames\":{},\"peak_snapshot_frames\":{},\"peak_total_frames\":{}}}",
            self.live_pressure,
            self.position_coalesced,
            self.live_overflow_position,
            self.live_overflow_ordered,
            self.live_closed_rejections,
            self.snapshot_batches_admitted,
            self.snapshot_frames_admitted,
            self.snapshot_batches_rejected,
            self.snapshot_frames_rejected,
            self.snapshot_overflow_recovery,
            self.snapshot_batches_dequeued,
            self.snapshot_frames_dequeued,
            self.snapshot_batches_abandoned,
            self.discarded_live_frames,
            self.discarded_snapshot_frames,
            self.peak_live_frames,
            self.peak_snapshot_frames,
            self.peak_total_frames,
        )
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum FrameKind {
    Live,
    Snapshot,
    SnapshotEnd,
}

impl FrameKind {
    fn is_snapshot(self) -> bool {
        self != Self::Live
    }
}

struct Queue {
    frames: VecDeque<(Message, FrameKind)>,
    live: usize,
    snapshots: usize,
    snapshot_batches: usize,
    peak_live: usize,
    peak_snapshot: usize,
    peak_total: usize,
    closed: bool,
    sealed: bool,
}

struct Shared {
    queue: Mutex<Queue>,
    ready: Notify,
    closed: Notify,
    live_cap: usize,
    snapshot_cap: usize,
    metrics: Arc<QueueMetrics>,
}

#[derive(Clone)]
pub(super) struct OutboundTx(Arc<Shared>);

pub(super) struct OutboundRx(OutboundTx);

#[cfg(test)]
pub(super) fn channel(live_cap: usize, snapshot_cap: usize) -> (OutboundTx, OutboundRx) {
    channel_with_metrics(live_cap, snapshot_cap, Arc::new(QueueMetrics::default()))
}

pub(super) fn channel_with_metrics(
    live_cap: usize,
    snapshot_cap: usize,
    metrics: Arc<QueueMetrics>,
) -> (OutboundTx, OutboundRx) {
    let tx = OutboundTx(Arc::new(Shared {
        queue: Mutex::new(Queue {
            frames: VecDeque::new(),
            live: 0,
            snapshots: 0,
            snapshot_batches: 0,
            peak_live: 0,
            peak_snapshot: 0,
            peak_total: 0,
            closed: false,
            sealed: false,
        }),
        ready: Notify::new(),
        closed: Notify::new(),
        live_cap,
        snapshot_cap,
        metrics,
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
    fn record_peaks(&self, q: &mut Queue) {
        // Update shared atomics only when a connection reaches a new local high.
        let m = &self.0.metrics;
        if q.live > q.peak_live {
            q.peak_live = q.live;
            m.peak_live_frames.fetch_max(q.live as u64, Ordering::Relaxed);
        }
        if q.snapshots > q.peak_snapshot {
            q.peak_snapshot = q.snapshots;
            m.peak_snapshot_frames.fetch_max(q.snapshots as u64, Ordering::Relaxed);
        }
        let total = q.frames.len();
        if total > q.peak_total {
            q.peak_total = total;
            m.peak_total_frames.fetch_max(total as u64, Ordering::Relaxed);
        }
    }

    fn close_locked(&self, q: &mut Queue) {
        if !q.closed {
            q.closed = true;
            q.sealed = true;
            let m = &self.0.metrics;
            if q.live != 0 {
                m.discarded_live_frames.fetch_add(q.live as u64, Ordering::Relaxed);
            }
            if q.snapshots != 0 {
                m.discarded_snapshot_frames.fetch_add(q.snapshots as u64, Ordering::Relaxed);
                m.snapshot_batches_abandoned.fetch_add(q.snapshot_batches as u64, Ordering::Relaxed);
            }
            q.frames.clear();
            q.live = 0;
            q.snapshots = 0;
            q.snapshot_batches = 0;
            self.0.ready.notify_one();
            self.0.closed.notify_one();
        }
    }

    pub(super) fn close(&self) {
        let mut q = self.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        self.close_locked(&mut q);
    }

    // Stop admitting new frames while retaining queued FIFO records for the
    // owning writer's bounded graceful-shutdown drain.
    pub(super) fn seal(&self) {
        let mut q = self.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        q.sealed = true;
        self.0.ready.notify_one();
    }

    pub(super) async fn wait_closed(&self) {
        loop {
            if self.0.queue.lock().unwrap_or_else(|e| e.into_inner()).closed {
                return;
            }
            self.0.closed.notified().await;
        }
    }

    pub(super) fn try_send(&self, message: Message) -> Result<(), ()> {
        let mut q = self.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        let m = &self.0.metrics;
        if q.closed || q.sealed {
            m.live_closed_rejections.fetch_add(1, Ordering::Relaxed);
            return Err(());
        }
        if q.live >= self.0.live_cap {
            m.live_pressure.fetch_add(1, Ordering::Relaxed);
            let mut replace = None;
            if let Some(pid) = position_pid(&message) {
                for (i, (pending, snapshot)) in q.frames.iter().enumerate().rev() {
                    if snapshot.is_snapshot() { break; }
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
                m.position_coalesced.fetch_add(1, Ordering::Relaxed);
            } else {
                // No safe replacement: explicit connection recovery rather
                // than silent loss of ordered data.
                if position_pid(&message).is_some() {
                    m.live_overflow_position.fetch_add(1, Ordering::Relaxed);
                } else {
                    m.live_overflow_ordered.fetch_add(1, Ordering::Relaxed);
                }
                self.close_locked(&mut q);
                return Err(());
            }
        }
        q.frames.push_back((message, FrameKind::Live));
        q.live += 1;
        self.record_peaks(&mut q);
        drop(q);
        self.0.ready.notify_one();
        Ok(())
    }

    pub(super) fn try_send_snapshot(&self, messages: Vec<Message>) -> Result<(), ()> {
        let mut q = self.0.queue.lock().unwrap_or_else(|e| e.into_inner());
        let m = &self.0.metrics;
        let count = messages.len();
        if q.closed || q.sealed {
            m.snapshot_batches_rejected.fetch_add(1, Ordering::Relaxed);
            m.snapshot_frames_rejected.fetch_add(count as u64, Ordering::Relaxed);
            return Err(());
        }
        if count > self.0.snapshot_cap.saturating_sub(q.snapshots) {
            m.snapshot_batches_rejected.fetch_add(1, Ordering::Relaxed);
            m.snapshot_frames_rejected.fetch_add(count as u64, Ordering::Relaxed);
            m.snapshot_overflow_recovery.fetch_add(1, Ordering::Relaxed);
            self.close_locked(&mut q);
            return Err(());
        }
        m.snapshot_batches_admitted.fetch_add(1, Ordering::Relaxed);
        m.snapshot_frames_admitted.fetch_add(count as u64, Ordering::Relaxed);
        if count == 0 {
            m.snapshot_batches_dequeued.fetch_add(1, Ordering::Relaxed);
        } else {
            q.snapshot_batches += 1;
            q.snapshots += count;
            q.frames.extend(messages.into_iter().enumerate().map(|(i, message)| {
                let kind = if i + 1 == count { FrameKind::SnapshotEnd } else { FrameKind::Snapshot };
                (message, kind)
            }));
            self.record_peaks(&mut q);
        }
        drop(q);
        self.0.ready.notify_one();
        Ok(())
    }
}

impl OutboundRx {
    pub(super) async fn recv(&mut self) -> Option<Message> {
        loop {
            {
                let mut q = self.0.0.queue.lock().unwrap_or_else(|e| e.into_inner());
                if q.closed { return None; }
                if let Some((message, snapshot)) = q.frames.pop_front() {
                    if snapshot.is_snapshot() {
                        q.snapshots -= 1;
                        self.0.0.metrics.snapshot_frames_dequeued.fetch_add(1, Ordering::Relaxed);
                        if snapshot == FrameKind::SnapshotEnd {
                            q.snapshot_batches -= 1;
                            self.0.0.metrics.snapshot_batches_dequeued.fetch_add(1, Ordering::Relaxed);
                        }
                    } else {
                        q.live -= 1;
                    }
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
        let stats = tx.0.metrics.snapshot();
        assert_eq!(stats.live_pressure, 1);
        assert_eq!(stats.position_coalesced, 1);
        assert_eq!(stats.snapshot_batches_admitted, 1);
        assert_eq!(stats.snapshot_batches_dequeued, 1);
        assert_eq!(stats.snapshot_frames_dequeued, 3);
        assert_eq!(stats.peak_total_frames, 5);
        assert_eq!(stats.discarded_live_frames, 0);
    }

    #[tokio::test]
    async fn shutdown_seal_drains_existing_fifo_without_new_admission() {
        let (tx, mut rx) = channel(2, 4);
        tx.try_send(frame(1)).unwrap();
        tx.try_send_snapshot(vec![frame(20), frame(16)]).unwrap();
        tx.seal();
        assert!(tx.try_send(frame(30)).is_err());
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
        let stats = tx.0.metrics.snapshot();
        assert_eq!(stats.live_overflow_position, 1);
        assert_eq!(stats.discarded_live_frames, 2);
        let (tx, mut rx) = channel(2, 3);
        tx.try_send_snapshot(vec![frame(20), frame(30), frame(16)]).unwrap();
        assert!(tx.try_send_snapshot(vec![frame(46)]).is_err());
        assert!(rx.recv().await.is_none());
        let stats = tx.0.metrics.snapshot();
        assert_eq!(stats.snapshot_overflow_recovery, 1);
        assert_eq!(stats.snapshot_batches_rejected, 1);
        assert_eq!(stats.snapshot_frames_rejected, 1);
        assert_eq!(stats.snapshot_batches_abandoned, 1);
        assert_eq!(stats.discarded_snapshot_frames, 3);
    }
}
