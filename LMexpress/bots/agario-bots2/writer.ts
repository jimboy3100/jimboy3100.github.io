class Writer {
    buffer: Buffer;
    byteOffset: number;
    constructor(size: number) {
        this.buffer = Buffer.allocUnsafe(size);
        this.byteOffset = 0;
    }
    writeUint8(value: number): void {
        this.buffer.writeUInt8(value, this.byteOffset++);
    }
    writeInt32(value: number): void {
        this.buffer.writeInt32LE(value, this.byteOffset);
        this.byteOffset += 4;
    }
    writeUint32(value: number): void {
        this.buffer.writeUInt32LE(value, this.byteOffset);
        this.byteOffset += 4;
    }
    writeString(string: string): void {
        for (let i = 0; i < string.length; i++) this.writeUint8(string.charCodeAt(i));
        this.writeUint8(0);
    }
}
export = Writer;
