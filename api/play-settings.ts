import type {GameReport} from './game-report';

// Older reports predate engine and renderer capture. Treat those fields as
// unknown, but never compare a known mismatch or a profiled run to normal play.
type Settings=Pick<GameReport,'quick'|'preset'|'gpu'|'engine'|'renderer'>;
export function samePlaySettings(a:Settings,b:Settings){
  return !!a.quick===!!b.quick&&(a.preset??'standard')===(b.preset??'standard')&&!!a.gpu===!!b.gpu&&
    (!a.engine||!b.engine||a.engine===b.engine)&&(!a.renderer||!b.renderer||a.renderer===b.renderer);
}
