import { useState } from 'react';
import BackToHome from '../components/BackToHome.jsx';
import fallbackImage from '../assets/kilimanjaro-hero.png';

const CAMERA_PAGE_URL =
  'https://www.earthcam.com/world/tanzania/moshi/?cam=mountkilimanjaro';
const SNAPSHOT_URL =
  'https://www.earthcam.com/cams/includes/image.php?logo=0&playbutton=0&s=1&img=7dmfGr9GfEww3pSC2vBcnA%3D%3D';

// Changes every 5 minutes so the browser doesn't show an old cached picture.
function getSnapshotUrl() {
  const bucket = Math.floor(Date.now() / (5 * 60 * 1000));
  return `${SNAPSHOT_URL}&t=${bucket}`;
}

export default function Camera() {
  const [snapshot] = useState(getSnapshotUrl);
  const [snapshotFailed, setSnapshotFailed] = useState(false);

  return (
    <main className="page-shell">
      <h1>Kilimanjaro Live Camera</h1>
      <p>Recent view of the mountain from Moshi. Open the live feed for current video.</p>

      <a
        className="camera-frame"
        href={CAMERA_PAGE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Watch the live Kilimanjaro camera on EarthCam"
      >
        <img
          src={snapshotFailed ? fallbackImage : snapshot}
          alt={
            snapshotFailed
              ? 'Mount Kilimanjaro'
              : 'Latest still from the Mount Kilimanjaro webcam in Moshi'
          }
          onError={() => setSnapshotFailed(true)}
        />
        <span className="camera-play">▶ Watch live on EarthCam</span>
      </a>

      <p className="camera-note">
        Camera by{' '}
        <a href={CAMERA_PAGE_URL} target="_blank" rel="noopener noreferrer">
          EarthCam
        </a>
        , hosted at EastPoint Hotel, Moshi. This is a view of the mountain from
        town, not a summit camera.
      </p>

      <div className="camera-actions">
        <BackToHome />
      </div>
    </main>
  );
}