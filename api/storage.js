import { endpoint } from '../lib/core.js';
import { database, storage } from '../lib/db.js';
export default endpoint(['GET'], async () => storage(await database()));
