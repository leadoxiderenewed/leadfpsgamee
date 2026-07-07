import Peer from 'peerjs';

export class NetworkManager {
    constructor(game) {
        this.game = game; // reference to main Game instance
        this.peer = null;
        this.connections = {}; // id -> connection
        this.isHost = false;
        this.myId = null;
        this.roomId = null;

        // Connected players list: { id: { isHost, loadout, status } }
        this.players = {};
    }

    init() {
        // Initialize PeerJS
        this.peer = new Peer({
            debug: 2
        });

        this.peer.on('open', (id) => {
            this.myId = id;
            console.log('My peer ID is: ' + id);
        });

        this.peer.on('error', (err) => {
            console.error('PeerJS error:', err);
            if (this.game.ui) {
                this.game.ui.showLobbyStatus('Connection error: ' + err.type, true);
            }
        });

        // Listen for incoming connections (if we are the host)
        this.peer.on('connection', (conn) => {
            if (!this.isHost) {
                // If not hosting, drop connection
                conn.close();
                return;
            }
            this.handleConnection(conn);
        });
    }

    hostGame() {
        this.isHost = true;
        this.roomId = this.myId; // Use my ID as room code
        this.players[this.myId] = { isHost: true, status: 'in-lobby' };

        if (this.game.ui) {
            this.game.ui.showRoomCode(this.roomId);
            this.game.ui.updatePlayerList(this.players);
            this.game.ui.showStartButton(true);
        }
    }

    joinGame(roomId) {
        if (!roomId || roomId.trim() === '') return;

        this.isHost = false;
        this.roomId = roomId;

        if (this.game.ui) {
            this.game.ui.showLobbyStatus('Connecting to room...');
        }

        const conn = this.peer.connect(roomId, {
            reliable: false // For low latency updates
        });

        this.handleConnection(conn);
    }

    handleConnection(conn) {
        conn.on('open', () => {
            this.connections[conn.peer] = conn;
            console.log('Connected to:', conn.peer);

            if (this.isHost) {
                this.players[conn.peer] = { isHost: false, status: 'in-lobby' };
                this.broadcastPlayerList();
            } else {
                if (this.game.ui) {
                    this.game.ui.showLobbyStatus('Connected to Host!');
                }
            }
        });

        conn.on('data', (data) => {
            this.handleIncomingData(conn.peer, data);
        });

        conn.on('close', () => {
            console.log('Connection closed:', conn.peer);
            delete this.connections[conn.peer];
            if (this.isHost) {
                delete this.players[conn.peer];
                this.broadcastPlayerList();
                this.game.handlePlayerDisconnect(conn.peer);
            } else if (conn.peer === this.roomId) {
                // Host disconnected - Handle Host Migration or drop back to menu
                if (this.game.ui) {
                    this.game.ui.showLobbyStatus('Host disconnected.', true);
                    // For simplicity, kick back to main menu
                    setTimeout(() => {
                        window.location.reload();
                    }, 3000);
                }
            }
        });
    }

    handleIncomingData(peerId, data) {
        try {
            const msg = typeof data === 'string' ? JSON.parse(data) : data;

            switch (msg.type) {
                case 'lobby_state':
                    if (!this.isHost) {
                        this.players = msg.players;
                        if (this.game.ui) this.game.ui.updatePlayerList(this.players);
                    }
                    break;
                case 'start_game':
                    if (!this.isHost) {
                        this.game.startPrepPhase();
                    }
                    break;
                case 'player_update':
                    // e.g. position, rotation, health, firing
                    if (this.game.state === 'combat') {
                        this.game.updateRemotePlayer(peerId, msg.state);

                        // If host, broadcast this state to other clients
                        if (this.isHost) {
                            this.broadcastExcept(peerId, {
                                type: 'player_update_remote',
                                peerId: peerId,
                                state: msg.state
                            });
                        }
                    }
                    break;
                case 'player_update_remote':
                    // Update another client's state
                    if (!this.isHost && this.game.state === 'combat') {
                        this.game.updateRemotePlayer(msg.peerId, msg.state);
                    }
                    break;
                case 'ai_update':
                    // Only Host sends AI updates
                    if (!this.isHost && this.game.state === 'combat') {
                        this.game.aiSystem.syncState(msg.state);
                    }
                    break;
                case 'game_event':
                    this.game.handleNetworkEvent(msg.event);
                    if (this.isHost) {
                        this.broadcastExcept(peerId, msg);
                    }
                    break;
            }
        } catch (e) {
            console.error("Error handling data", e);
        }
    }

    broadcast(data) {
        const msg = JSON.stringify(data);
        for (let peerId in this.connections) {
            if (this.connections[peerId].open) {
                this.connections[peerId].send(msg);
            }
        }
    }

    broadcastExcept(excludeId, data) {
        const msg = JSON.stringify(data);
        for (let peerId in this.connections) {
            if (peerId !== excludeId && this.connections[peerId].open) {
                this.connections[peerId].send(msg);
            }
        }
    }

    sendToHost(data) {
        if (this.isHost) return;
        const conn = this.connections[this.roomId];
        if (conn && conn.open) {
            conn.send(JSON.stringify(data));
        }
    }

    broadcastPlayerList() {
        if (!this.isHost) return;
        this.broadcast({
            type: 'lobby_state',
            players: this.players
        });
        if (this.game.ui) this.game.ui.updatePlayerList(this.players);
    }
}