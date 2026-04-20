import * as Phaser from 'phaser';
import { Boot }      from './scenes/Boot';
import { Preloader } from './scenes/Preloader';
import { GameScene } from './scenes/GameScene';
import { FarmScene } from './scenes/FarmScene';
import { ZoneScene } from './scenes/ZoneScene';

const config = {
  type: Phaser.AUTO,
  backgroundColor: '#2d5a27',
  render: { pixelArt: true, antialias: false },
  scale: {
    parent: 'game-container',
    mode: Phaser.Scale.RESIZE,
    width: '100%',
    height: '100%',
  },
  scene: [Boot, Preloader, GameScene, FarmScene, ZoneScene],
};

const StartGame = (_parent) => new Phaser.Game(config);

export default StartGame;
