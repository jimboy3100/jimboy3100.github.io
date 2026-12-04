/* Shared opt-in integration helpers, extracted from the Batch P browser runner. */
import net = require('node:net');
export const sleep = (ms:number):Promise<void> => new Promise(resolve=>setTimeout(resolve,ms));
export function listen(server:net.Server):Promise<number>{
    return new Promise((resolve,reject)=>{
        const fail=(error:Error):void=>reject(error);
        server.once('error',fail);
        server.listen(0,'127.0.0.1',()=>{
            server.removeListener('error',fail);
            const address=server.address();
            if(!address||typeof address==='string')reject(Error('Missing loopback address'));
            else resolve(address.port);
        });
    });
}
export async function freePort():Promise<number>{
    const reservation=net.createServer();
    try{return await listen(reservation);}
    finally{if(reservation.listening)await new Promise<void>(resolve=>reservation.close(()=>resolve()));}
}
