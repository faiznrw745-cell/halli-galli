import { createSoloSession } from './solo.js';
import { serverAddress } from './online.js';

globalThis.belBuahAndroid = { solo:createSoloSession(), serverAddress };
await import('../public/app.js');
