import { YOUTUBE_EMBED_BASE, YOUTUBE_ID_PATTERN } from '../config';
import styles from './YouTubePlayer.module.css';

/** A normal, visible player. Rendered only after the person clicks Watch on YouTube. */
export function YouTubePlayer(props: { youtubeId: string; title: string }) {
  if (!YOUTUBE_ID_PATTERN.test(props.youtubeId)) return null;
  return (
    <div className={styles.frame}>
      <iframe
        className={styles.iframe}
        src={`${YOUTUBE_EMBED_BASE}${props.youtubeId}?autoplay=1&rel=0`}
        title={`YouTube player: ${props.title}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}
