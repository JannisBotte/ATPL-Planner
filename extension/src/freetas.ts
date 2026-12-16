/** FreeTAS (freetas.ai.studio): reads what the site loads and shows, and the quiz history it keeps in the browser. */
import { readFreetasStore } from './freetasStore';
import { startReader } from './reader';

startReader('freetas', { store: readFreetasStore });
