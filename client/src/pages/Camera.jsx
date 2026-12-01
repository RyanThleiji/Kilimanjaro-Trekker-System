import { useEffect, useState } from 'react';
import BackToHome from '../components/BackToHome.jsx';
import fallbackImage from '../assets/kilimanjaro-hero.png';

const CAMERA_PAGE_URL =
  'https://www.earthcam.com/world/tanzania/moshi/?cam=mountkilimanjaro';
const SNAPSHOT_URL =
  'https://www.earthcam.com/cams/includes/image.php?logo=0&playbutton=0&s=1&img=7dmfGr9GfEww3pSC2vBcnA%3D%3D';

function getSnapshotUrl() {
  return `${SNAPSHOT_URL}&t=${Date.now()}`;
}

export default function Camera() {
  const [snapshot, setSnapshot] = useState(getSnapshotUrl);
  const [snapshotFailed, setSnapshotFailed] = useState(false);

  function refreshSnapshot() {
    setSnapshot(getSnapshotUrl());
    setSnapshotFailed(false);
  }

  useEffect(() => {
    const timer = setInterval(refreshSnapshot, 30000);
    return () => clearInterval(timer);
  }, []);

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

      <p role="status">{snapshotFailed ? 'Snapshot unavailable. Showing a mountain image; retrying automatically.' : 'Requests a fresh snapshot every 30 seconds.'}</p>

      <p className="camera-note">
        Camera by{' '}
        <a href={CAMERA_PAGE_URL} target="_blank" rel="noopener noreferrer">
          EarthCam
        </a>
        , hosted at EastPoint Hotel, Moshi. This is a view of the mountain from
        town, not a summit camera.
      </p>

      <div className="camera-actions">
        <button className="secondary-button" onClick={refreshSnapshot}>Refresh snapshot</button>
        <BackToHome />
      </div>
    </main>
  );
}
