const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mineflayer = require('mineflayer');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

let bot;

function sendBotUpdate() {
    if (!bot) return;
    const window = bot.currentWindow || bot.inventory;
    if (!window || !window.slots) return;

    // FIX: Safely parse the window title
    let title = "Your Inventory";
    if (window.title) {
        try {
            // Some versions send JSON, others send strings
            const parsed = JSON.parse(window.title);
            title = parsed.text || parsed.translate || window.title;
        } catch (e) {
            title = window.title; // If not JSON, use as-is
        }
    }

    const items = window.slots.map((item, index) => {
        if (!item) return { slot: index, name: null };
        return { slot: index, name: item.displayName, count: item.count };
    });

    io.emit('bot-status', {
        health: bot.health || 20,
        food: bot.food || 20,
        inventory: items,
        windowTitle: title
    });
}

io.on('connection', (socket) => {
    socket.on('join-server', (data) => {
        const { host, port, username, version } = data;
        if (bot) { try { bot.end(); } catch (e) {} }

        bot = mineflayer.createBot({
            host: host.trim(),
            port: parseInt(port),
            username: username.trim(),
            version: version || false,
            auth: 'offline',
            brand: 'vanilla'
        });

        bot.on('spawn', () => {
            io.emit('log', `[System] Bot Spawned.`);
            
            const initInventory = () => {
                if (bot && bot.inventory) {
                    // Only attach if not already attached
                    bot.inventory.removeAllListeners('updateSlot');
                    bot.inventory.on('updateSlot', sendBotUpdate);
                    sendBotUpdate();
                } else if (bot) {
                    setTimeout(initInventory, 100);
                }
            };
            initInventory();
        });

        bot.on('windowOpen', (window) => {
            io.emit('log', `[Window] Opened: ${window.title}`);
            window.on('updateSlot', sendBotUpdate);
            sendBotUpdate();
        });

        bot.on('windowClose', () => {
            io.emit('log', `[Window] Closed.`);
            sendBotUpdate();
        });

        bot.on('message', (m) => io.emit('log', m.toString()));
        bot.on('health', sendBotUpdate);
        bot.on('error', (e) => io.emit('log', `Error: ${e.message}`));
        bot.on('kicked', (r) => io.emit('log', `Kicked: ${r.toString()}`));
    });

    socket.on('window-click', (data) => {
        if (!bot) return;
        const window = bot.currentWindow || bot.inventory;
        const mode = data.shift ? 1 : 0;
        
        if (data.slot >= 0 && data.slot < window.slots.length) {
            bot.clickWindow(data.slot, 0, mode)
                .then(() => sendBotUpdate())
                .catch(err => console.log("Click Error:", err.message));
        }
    });

    socket.on('send-chat', (msg) => { if (bot) bot.chat(msg); });
});

server.listen(3000, () => console.log('SK-Client Panel: http://localhost:3000'));