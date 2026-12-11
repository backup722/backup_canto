import { useLayoutEffect, useRef } from "react";
import { Link } from "react-router-dom";
import Icon from "../component/Icon";
import SessionProblem from "../component/SessionProblem";
import ThemePicker from "../component/ThemePicker";
import { useAuth } from "../store/useAuth";
import StudyCarousel from "../component/StudyCarousel";
import "./IntroPage.css";

const entryKey = "canto:intro-seen";

const steps = [
  ["Save a playlist", "Paste a YouTube playlist or video link to add it to your library."],
  ["Watch and take notes", "Open a lesson and keep your notes beside the player."],
  ["Pick up where you left off", "Mark lessons complete and come back to the ones you still want to watch."],
];

function IntroMark() {
  return <span className="intro-mark"><Icon name="play_circle" />Canto</span>;
}

function IntroEntry() {
  const entry = useRef(null);
  useLayoutEffect(() => {
    try {
      if (window.sessionStorage.getItem(entryKey) === "1") return;
      window.sessionStorage.setItem(entryKey, "1");
    } catch {
      return;
    }
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) entry.current.hidden = false;
  }, []);

  return <div ref={entry} hidden className="intro-entry" aria-hidden="true"
    onAnimationEnd={(event) => { event.currentTarget.hidden = true; }}>
    <IntroMark />
  </div>;
}

export default function IntroPage() {
  const { isSignedIn } = useAuth();
  if (isSignedIn) return <SessionProblem />;

  return <div className="intro-page">
    <a className="skip-link" href="#intro-main">Skip to content</a>
    <IntroEntry />
    <header className="intro-chrome intro-width">
      <IntroMark />
      <Link className="intro-signin" to="/login">Sign in</Link>
    </header>

    <main id="intro-main" className="intro-main" tabIndex={-1}>
      <section className="intro-hero intro-width" aria-labelledby="intro-title">
        <h1 id="intro-title">Turn YouTube into your study desk.</h1>
        <p>Organize your playlists, watch at your own pace, and keep notes beside each video.</p>
        <div className="intro-actions">
          <Link className="intro-action intro-primary" to="/register">Get started</Link>
          <a className="intro-action" href="#how-it-works">How it works</a>
        </div>
      </section>

      <StudyCarousel />

      <section id="how-it-works" className="intro-flow intro-width" aria-labelledby="intro-flow-title" tabIndex={-1}>
        <h2 id="intro-flow-title">From playlist to study plan.</h2>
        <ol className="intro-steps">
          {steps.map(([title, detail]) => <li key={title}><h3>{title}</h3><p>{detail}</p></li>)}
        </ol>
        <Link className="intro-action intro-primary" to="/register">Start your library</Link>
      </section>
    </main>

    <footer className="intro-footer intro-width">
      <small>© {new Date().getFullYear()} Canto.</small>
      <ThemePicker />
    </footer>
  </div>;
}
