import AboutOrganizationSection from "./AboutOrganizationSection";
import ContributorSection from "./ContributorSection";
import FAQAccordionSection from "./FAQAccordionSection";
import FeatureShowcaseSection from "./FeatureShowcaseSection";
import FinalCTASection from "./FinalCTASection";
import HeroSection from "./HeroSection";
import HowItWorksSection from "./HowItWorksSection";
import MarketingFooter from "./MarketingFooter";
import MarketingNavbar from "./MarketingNavbar";
import ProductIntroduction from "./ProductIntroduction";
import TeamSection from "./TeamSection";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-brand-surface text-brand-text">
      <MarketingNavbar />
      <main>
        <HeroSection />
        <ProductIntroduction />
        <HowItWorksSection />
        <FeatureShowcaseSection />
        <AboutOrganizationSection />
        <ContributorSection />
        <FAQAccordionSection />
        <FinalCTASection />
        <TeamSection />
      </main>
      <MarketingFooter />
    </div>
  );
}
