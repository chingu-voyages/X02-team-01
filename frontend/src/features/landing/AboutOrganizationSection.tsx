import {
  ArrowUpRight,
  CalendarDays,
  Globe,
  GraduationCap,
  UsersRound,
} from "lucide-react";

const organizationStats = [
  {
    value: "2017",
    label: "Year founded",
    icon: CalendarDays,
  },
  {
    value: "100+",
    label: "Countries represented",
    icon: Globe,
  },
  {
    value: "5,500+",
    label: "Agile MBA™ graduates",
    icon: GraduationCap,
  },
];

export default function AboutOrganizationSection() {
  return (
    <section
      id="about"
      aria-labelledby="organization-heading"
      className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24"
    >
      <div className="mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:w-[80%] lg:px-0">
        <div className="grid grid-cols-1 items-center gap-10 md:grid-cols-2 lg:gap-16">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand-primary">
              About The Job Hackers
            </p>

            <h2
              id="organization-heading"
              className="mt-5 font-[family-name:var(--font-poppins)] text-2xl font-semibold leading-tight tracking-[-0.025em] text-brand-primary-dark sm:text-3xl lg:text-[2.5rem]"
            >
              Empowering people.{" "}
              <br className="hidden lg:block" />
              Transforming careers.
            </h2>

            <p className="mt-5 text-base leading-[1.8] text-brand-text/80">
              Founded in 2017, The Job Hackers is a nonprofit
              organization dedicated to helping people of all
              backgrounds and skill levels build meaningful
              careers and thrive in an evolving workplace.
              With a global community spanning over 100
              countries and more than 5,500 Agile MBA™ course
              graduates, The Job Hackers empowers individuals
              through education, collaboration and continuous
              learning.
            </p>

            <a
              href="https://www.thejobhackers.org"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-7 inline-flex items-center gap-2 text-sm font-bold text-brand-primary underline underline-offset-4 transition-colors hover:text-brand-primary-dark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-primary"
            >
              Learn More About The Job Hackers
              <ArrowUpRight
                className="size-5 shrink-0"
                aria-hidden="true"
              />
            </a>
          </div>

          <div className="relative isolate flex aspect-[4/3] min-w-0 flex-col items-center justify-center overflow-hidden rounded-2xl bg-brand-primary-dark bg-[radial-gradient(ellipse_at_top_right,#ff99334d,transparent_45%),linear-gradient(135deg,#161641_0%,#333399_100%)] p-6 text-center sm:p-8">

            <UsersRound
              className="mb-5 size-10 text-brand-accent"
              aria-hidden="true"
            />

            <p className="font-[family-name:var(--font-poppins)] text-lg font-semibold text-white">
              Building careers together.
            </p>

            <p className="mt-3 max-w-xs text-sm leading-relaxed text-white/85">
              Education, collaboration and continuous learning.
            </p>
          </div>
        </div>

        <ul className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3 lg:mt-24">
          {organizationStats.map((stat) => {
            const Icon = stat.icon;

            return (
              <li
                key={stat.label}
                className="flex min-w-0 items-center gap-4 rounded-xl border border-brand-border bg-white p-5 shadow-[0_8px_28px_#1616410d] md:flex-col md:items-start lg:p-7"
              >
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#eeecfa] text-brand-primary">
                  <Icon
                    className="size-5"
                    aria-hidden="true"
                  />
                </div>

                <div className="min-w-0">
                  <p className="font-[family-name:var(--font-poppins)] text-3xl font-semibold leading-tight tracking-tight text-brand-primary-dark lg:text-[3.25rem]">
                    {stat.value}
                  </p>

                  <p className="mt-2 text-xs font-bold uppercase leading-relaxed tracking-[0.08em] text-brand-text/75">
                    {stat.label}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
