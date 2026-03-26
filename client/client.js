const net = require('net');
const readline = require('readline');
const crypto = require('crypto');

// Konfigurasi
const DEFAULT_HOST = 'localhost';
const DEFAULT_PORT = 3000;
const DEFAULT_ADDRESS = `miner-${Math.random().toString(36).substring(2, 8)}`;

const args = process.argv.slice(2);
const host = args[0] || DEFAULT_HOST;
const port = args[1] || DEFAULT_PORT;
const minerAddress = args[2] || DEFAULT_ADDRESS;

console.log(`Miner address: ${minerAddress}`);
console.log(`Connecting to ${host}:${port}...`);

let miningActive = false;
let currentWork = null;
let currentNonce = 0;

const socket = net.createConnection({ host, port }, () => {
    console.log('Connected to server.');
    sendMessage({ type: 'join', address: minerAddress });
});

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '> '
});

function sendMessage(obj) {
    socket.write(JSON.stringify(obj) + '\n');
}

function stopMining() {
    if (miningActive) {
        miningActive = false;
        console.log('Mining stopped.');
    }
}

function startMining(work) {
    if (miningActive) {
        console.log('New work arrived, restarting mining...');
        stopMining();
    }
    miningActive = true;
    currentWork = work;
    currentNonce = 0;
    console.log(`Mining started. Difficulty: ${work.difficulty || 4}`);
    mineLoop();
}

function mineLoop() {
    if (!miningActive) return;

    const BATCH_SIZE = 1000;
    function processBatch() {
        if (!miningActive) return;

        const startNonce = currentNonce;
        for (let i = 0; i < BATCH_SIZE && miningActive; i++) {
            const nonce = startNonce + i;
            const dataToHash = currentWork.data + nonce;
            const hash = crypto.createHash('sha256').update(dataToHash).digest('hex');
            const difficulty = currentWork.difficulty || 4;
            if (hash.startsWith('0'.repeat(difficulty))) {
                console.log('Block found! Submitting...');
                sendMessage({
                    type: 'block',
                    nonce: nonce,
                    hash: hash,
                    workData: currentWork.data
                });
                stopMining();
                return;
            }
        }
        currentNonce += BATCH_SIZE;
        setImmediate(processBatch);
    }
    processBatch();
}

socket.on('data', (data) => {
    try {
        const lines = data.toString().split('\n').filter(line => line.trim());
        for (const line of lines) {
            const msg = JSON.parse(line);
            // Hanya tampilkan pesan penting
            if (msg.type === 'welcome') {
                console.log(`Welcome! Coin: ${msg.coin} (${msg.symbol})`);
                rl.prompt();
            } else if (msg.type === 'work') {
                console.log('New mining work received.');
                startMining(msg);
                rl.prompt();
            } else if (msg.type === 'error') {
                console.error(`Error: ${msg.reason}`);
            } else if (msg.type === 'block' && msg.status === 'accepted') {
                console.log('Block accepted by server.');
            }
        }
    } catch (err) {
        console.error('Failed to parse server message.');
    }
});

socket.on('close', () => {
    console.log('Connection closed.');
    rl.close();
    process.exit(0);
});

socket.on('error', (err) => {
    console.error('Connection error:', err.message);
    rl.close();
    process.exit(1);
});

rl.on('line', (line) => {
    const cmd = line.trim().toLowerCase();
    if (cmd === '') {
        rl.prompt();
        return;
    }

    if (cmd === 'help') {
        console.log(`
Commands:
  help            - show this help
  start           - start mining manually (if work available)
  stop            - stop current mining
  status          - show mining status
  quit / exit     - disconnect and exit
        `);
    } else if (cmd === 'start') {
        if (!miningActive && currentWork) {
            startMining(currentWork);
        } else if (miningActive) {
            console.log('Mining already active.');
        } else {
            console.log('No work available. Wait for server.');
        }
    } else if (cmd === 'stop') {
        if (miningActive) {
            stopMining();
        } else {
            console.log('Mining not active.');
        }
    } else if (cmd === 'status') {
        console.log(`Mining: ${miningActive ? 'active' : 'idle'}`);
        if (currentWork) console.log(`Work data: ${currentWork.data.substring(0, 20)}..., difficulty: ${currentWork.difficulty || 4}`);
        else console.log('No work data.');
    } else if (cmd === 'quit' || cmd === 'exit') {
        socket.end();
        rl.close();
        process.exit(0);
    } else {
        try {
            const obj = JSON.parse(cmd);
            sendMessage(obj);
            console.log('Message sent.');
        } catch (err) {
            console.error('Invalid command. Type "help" for commands.');
        }
    }
    rl.prompt();
});

rl.on('SIGINT', () => {
    console.log('\nDisconnecting...');
    socket.end();
    rl.close();
    process.exit(0);
});