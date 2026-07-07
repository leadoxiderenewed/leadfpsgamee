import { Game } from './Game.js';

// Wait for DOM
document.addEventListener('DOMContentLoaded', () => {
    const game = new Game();
    game.init();
});