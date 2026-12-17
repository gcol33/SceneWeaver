import { paths, story } from '../../example/paths.ts';
import { registerTextAudit } from './text-audit.ts';
import { registerNativeParity } from './native-parity.ts';
import { registerPlaythrough } from './playthrough.ts';

registerTextAudit(story);
registerNativeParity(0);
registerPlaythrough(story, paths, ['pier', 'recap']);
