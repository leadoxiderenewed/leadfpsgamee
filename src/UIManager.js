export class UIManager {
    constructor(game) {
        this.game = game;
        this.screens = {
            'main-menu': document.getElementById('main-menu'),
            'multiplayer-lobby': document.getElementById('multiplayer-lobby'),
            'prep-phase': document.getElementById('prep-phase'),
            'hud': document.getElementById('hud')
        };

        this.bindEvents();
    }

    bindEvents() {
        // Main Menu
        document.getElementById('btn-singleplayer').addEventListener('click', () => {
            this.game.startSinglePlayer();
        });

        document.getElementById('btn-multiplayer').addEventListener('click', () => {
            this.showScreen('multiplayer-lobby');
        });

        // Lobby
        document.getElementById('btn-host-game').addEventListener('click', () => {
            this.game.network.hostGame();
        });

        document.getElementById('btn-join-game').addEventListener('click', () => {
            const code = document.getElementById('input-room-code').value;
            this.game.network.joinGame(code);
        });

        document.getElementById('btn-start-game').addEventListener('click', () => {
            // Host starts the game
            this.game.network.broadcast({ type: 'start_game' });
            this.game.startPrepPhase();
        });

        document.getElementById('btn-back-main').addEventListener('click', () => {
            this.showScreen('main-menu');
        });
    }

    showScreen(screenId) {
        for (let id in this.screens) {
            if (this.screens[id]) {
                if (id === screenId) {
                    this.screens[id].classList.remove('hidden');
                } else {
                    this.screens[id].classList.add('hidden');
                }
            }
        }
    }

    // Lobby updates
    showRoomCode(code) {
        document.getElementById('room-code-display').classList.remove('hidden');
        document.getElementById('current-room-code').innerText = code;
    }

    showStartButton(show) {
        const btn = document.getElementById('btn-start-game');
        if (show) btn.classList.remove('hidden');
        else btn.classList.add('hidden');
    }

    showLobbyStatus(msg, isError = false) {
        const el = document.getElementById('lobby-status');
        el.innerText = msg;
        el.style.color = isError ? '#ff4444' : '#fff';
    }

    updatePlayerList(players) {
        const list = document.getElementById('player-list');
        list.innerHTML = '';
        for (let id in players) {
            const li = document.createElement('li');
            li.innerText = `Player ${id.substring(0, 5)} ${players[id].isHost ? '(Host)' : ''}`;
            list.appendChild(li);
        }
    }

    // Prep Phase
    startPrepTimer() {
        let timeLeft = 10;
        const timerEl = document.getElementById('prep-timer');
        timerEl.innerText = timeLeft;

        const interval = setInterval(() => {
            timeLeft--;
            timerEl.innerText = timeLeft;
            if (timeLeft <= 0) {
                clearInterval(interval);
                this.game.startCombat();
            }
        }, 1000);
    }

    getLoadout() {
        return {
            primary: document.getElementById('primary-weapon').value,
            secondary: document.getElementById('secondary-weapon').value
        };
    }

    // HUD Updates
    updateHealth(hp) {
        const bar = document.getElementById('health-bar');
        const text = document.getElementById('health-text');

        const percentage = Math.max(0, Math.min(100, hp));
        bar.style.width = percentage + '%';
        text.innerText = Math.round(hp) + ' HP';

        if (percentage < 30) {
            bar.style.backgroundColor = '#8b0000'; // Dark red when low
        } else {
            bar.style.backgroundColor = '#ff4444';
        }
    }

    updateWeaponInfo(name, current, reserve) {
        document.getElementById('weapon-name').innerText = name;
        document.getElementById('current-ammo').innerText = current;
        document.getElementById('reserve-ammo').innerText = reserve;
    }

    showDamageEffect() {
        const overlay = document.getElementById('damage-overlay');
        overlay.style.opacity = '1';
        setTimeout(() => {
            overlay.style.opacity = '0';
        }, 300);
    }
}