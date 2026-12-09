import ProjectNavbar from "@/components/project-navbar";
import MobileNavbar from "@/components/mobile-navbar";
import OpentextHero from "@/components/opentexthero";
import OpentextBackground from "@/components/opentextbackground";
import OpentextBrief from "@/components/opentextbrief";
import OpentextComponents from "@/components/opentextcomponents";
import OpentextTokens from "@/components/opentexttokens";
import OpentextFollowup from "@/components/opentextfollowup";
import OpentextMemories from "@/components/opentextmemories";
import "@/styles/navbar.css";
import "@/styles/mobile-navbar.css";
import "@/styles/opentext_hero.css";
import "@/styles/opentext_background.css";
import "@/styles/opentext_brief.css";
import "@/styles/opentext_components.css";
import "@/styles/opentext_tokens.css";
import "@/styles/opentext_followup.css";
import "@/styles/opentext_memories.css";
import { ProjectIntroCards, ProjectEnding } from "@/components/globalcomponents";
import SectionDial, { type DialSection } from "@/components/sectiondial";


// Sections shown on the dial; each id is an anchor on this page.
const DIAL_SECTIONS: DialSection[] = [
  { id: "overview", label: "Overview" },
  { id: "background", label: "Background" },
  { id: "four-modes", label: "The Four Modes" },
  { id: "components", label: "Components" },
  { id: "tokens", label: "Tokens" },
  { id: "takeaways", label: "Takeaways" },
  { id: "memories", label: "Memories" },
];

export default function OpentextPage() {
  return (
    <main className="opentext">
      <ProjectNavbar />
      <MobileNavbar />
      <OpentextHero />
      <ProjectIntroCards
          mainObjectiveText="Establish new modes for design system components"
          teamText="Designer - team of 5"
          timelineText="3 Months"
          resultText="10+ components in 4 modes with mockups and reusable guidelines"
      />
      <OpentextBackground />
      <OpentextBrief />
      <OpentextComponents />
      <OpentextTokens />
      <OpentextFollowup />
      <OpentextMemories />
      {/* Add your content here */}
      <ProjectEnding nextCaseLink="/potsale" />
      <SectionDial sections={DIAL_SECTIONS} ariaLabel="Opentext design system case study sections" />
    </main>
  );
}

