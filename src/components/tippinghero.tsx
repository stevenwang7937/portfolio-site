import "@/styles/tipping_hero.css";

export default function TippingHero() {
  return (
    <section id="overview" className="tipping__hero">
      <div className="content-container">
        <div className="tipping__content">
          <h1 className="text-display tipping__title">Tipping App</h1>
          <div className="text-body tipping__meta">
            <p className="tipping__meta-item">Internship</p>
            <p className="tipping__meta-item">Designer - team of 8</p>
            <p className="tipping__meta-item">Design Agency Client Work</p>
            <p className="tipping__meta-item">Mobile Application</p>
          </div>
        </div>
      </div>
    </section>
  );
}

