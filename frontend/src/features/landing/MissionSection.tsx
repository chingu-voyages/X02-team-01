export default function MissionSection() {
  return (
    <section
      id="mission"
      aria-labelledby="mission-heading"
      className="bg-brand-surface bg-[radial-gradient(ellipse_at_top_right,#ff99331a,transparent_45%),linear-gradient(145deg,#e5e4f3_0%,#f6f6fc_75%)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-6 px-5 sm:px-8 md:grid-cols-[1fr_2fr] md:gap-12 lg:w-[80%] lg:px-0">
        <div>
          <h2
            id="mission-heading"
            className="text-xs font-bold uppercase tracking-[0.15em] text-brand-primary"
          >
            Our Mission
          </h2>

          <div
            aria-hidden="true"
            className="mt-4 h-0.5 w-10 rounded-full bg-brand-accent"
          />
        </div>

        <p className="max-w-3xl font-[family-name:var(--font-poppins)] text-2xl font-semibold leading-[1.35] tracking-[-0.025em] text-brand-primary-dark sm:text-3xl lg:text-[2.5rem]">
          To help people get hired, develop their careers
          and build the knowledge and skills to solve
          real-world problems.
        </p>
      </div>
    </section>
  );
}
