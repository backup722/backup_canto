import { lazy, Suspense, useCallback, useContext } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { AuthContext } from "../store/useAuth";
import { useStandaloneReceipt } from "../store/useStandaloneReceipt";
import { savedVideoPath, watchPath } from "../routes/workspacePaths";
import Icon from "../component/Icon";
import { Button } from "../component/ui/Button";

const StandaloneVideoStudy = lazy(() => import("../component/StandaloneVideoStudy"));

function SavedVideoList({ owner, studio }) {
  const { videos, loadFailed, refresh, updateVideo } = useOutletContext();
  const { videoId } = useParams();
  const navigate = useNavigate();
  const openVideo = useCallback(id => navigate(studio ? watchPath(id) : savedVideoPath(id)), [navigate,studio]);
  const closeVideo = useCallback(() => navigate("/saved-videos", { replace: true }), [navigate]);
  const { receipt, notice } = useStandaloneReceipt(owner, refresh);

  return <>
    {(notice || receipt) && <p className={notice?.error ? "mb-4 text-sm text-danger" : "mb-4 text-sm text-text-2"}
      role={notice?.error ? "alert" : "status"}>{notice?.message ?? "Video import is in progress."}</p>}
    {loadFailed && <div className="mb-4 flex flex-wrap items-center gap-3">
      <p role="alert">Could not load saved videos.</p><Button onClick={refresh}>Retry</Button>
    </div>}
    {videos === null && !loadFailed && <p role="status" className="text-text-2">Loading saved videos…</p>}
    {videoId && videos && !videos.some(video => video.youtubeVideoId === videoId) && <p role="status" className="mb-4 text-text-2">This video isn’t in your saved videos.</p>}
    {videos?.length === 0 && !receipt && !loadFailed && <section className="studio-empty py-12 text-center">
      <Icon name="video_library" className="mb-4 size-8 text-text-3" />
      <h2 className="section-title mb-2">No saved videos yet</h2>
      <p className="text-text-2">Use Import in the top bar to save a standalone video.</p>
    </section>}
    {videos?.length > 0 && <Suspense fallback={<p role="status">Opening saved videos…</p>}>
      <StandaloneVideoStudy owner={owner} videos={videos} onChange={updateVideo} routeVideoId={videoId}
        onRouteVideo={openVideo} onRouteClose={closeVideo} studio={studio} />
    </Suspense>}
  </>;
}

export default function SavedVideos({ studio = false } = {}) {
  const user = useContext(AuthContext)?.user;
  const owner = user?.id || user?._id;

  if (studio) return owner && <SavedVideoList key={owner} owner={owner} studio />;

  return <div className="studio-home">
    <header className="studio-heading">
      <h1 id="standalone-video-title" className="section-title">Saved videos</h1>
    </header>
    {owner && <SavedVideoList key={owner} owner={owner} />}
  </div>;
}
