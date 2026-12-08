// @ts-check
/* byte-reader.js — LmByteReader, the first-party little-endian reader over the bytes of a packet:
 * a Uint8Array (indexing, length, byteOffset, subarray as before) with the Node Buffer readers the
 * packet parsers call. decompressMessage (ws-codec.js) returns one, and the opcode 16 world
 * updates of the main connection (packet-dispatcher.js) and of spect.js wrap their DataView in
 * one, with no copy (the same ArrayBuffer, offset and length). It replaces the browserified Buffer
 * of utils/buffer.js (retired with the old LMexpress.html page on 2026-12-08; Git history).
 *
 * Every read goes through a DataView over the same bytes, built on the first read: an offset
 * past the end throws a RangeError of the page (as buffer.js did), which the parsers catch as a
 * packet cut short; never this[offset], which reads undefined there.
 */
(function () {
    class LmByteReader extends Uint8Array {
        /** the DataView over these bytes (null until the first read) */
        _lmDv: DataView | null;
        /** the Uint8Array signature: (buffer, byteOffset, length), or a length from subarray / slice */
        constructor(buffer: ArrayBufferLike, byteOffset?: number, length?: number) {
            super(buffer, byteOffset, length);
            this._lmDv = null;
        }
        /** @returns {DataView} */
        _lmView(): DataView {
            return this._lmDv || (this._lmDv = new DataView(this.buffer, this.byteOffset, this.byteLength));
        }
        /** @param {number} offset @returns {number} */
        readUInt8(offset: number): number {
            return this._lmView().getUint8(offset);
        }
        /** @param {number} offset @returns {number} */
        readUInt16LE(offset: number): number {
            return this._lmView().getUint16(offset, true);
        }
        /** @param {number} offset @returns {number} */
        readUInt32LE(offset: number): number {
            return this._lmView().getUint32(offset, true);
        }
        /** @param {number} offset @returns {number} */
        readInt32LE(offset: number): number {
            return this._lmView().getInt32(offset, true);
        }
        /** @param {number} offset @returns {number} */
        readDoubleLE(offset: number): number {
            return this._lmView().getFloat64(offset, true);
        }
        /** the cipher's write path (runtime-globals.js lmShiftMessage): returns the offset after the byte
         * @param {number} value @param {number} offset @returns {number} */
        writeUInt8(value: number, offset: number): number {
            this._lmView().setUint8(offset, value);
            return offset + 1;
        }
    }
    window.LmByteReader = LmByteReader;
})();
window._lmCore_byte_reader = true;
