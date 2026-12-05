import { User } from "lucide-react";
import { TeamMembers } from "./landing-data";

export default function TeamSection() {
  return (
    <section className="bg-white py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-brand-primary-dark sm:text-4xl">
            Meet the people behind the practice.
          </h2>
          <p className="mt-4 text-base leading-7 text-brand-text/80 sm:text-lg">
            Designed collaboratively. Built with purpose. Created to help
            learners move forward with confidence.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-5">
          {TeamMembers.map((member) => (
            <article key={member.name} className="flex flex-col items-center">
              <div className="flex aspect-3/4 w-full flex-col items-center justify-between rounded-2xl border border-dashed border-brand-border bg-brand-surface p-4 text-center">
                <span className="text-[10px] font-medium uppercase tracking-wider text-brand-text/60">
                  Replaceable illustration · 3D character
                </span>
                <div className="flex size-20 items-center justify-center rounded-full bg-brand-secondary/50 text-brand-primary-dark">
                  <User className="size-10" aria-hidden="true" />
                </div>
                <span className="h-2" aria-hidden="true" />
              </div>

              <h3 className="mt-4 text-base font-bold text-brand-primary-dark">
                {member.name}
              </h3>
              <p className="text-xs font-medium text-brand-text/70">
                {member.role}
              </p>
            </article>
          ))}
        </div>

        <p className="mt-10 text-center text-xs text-brand-text/70">
          [Collaboration credit placeholder: built through Chingu Voyage XP with
          The Job Hackers. Wording subject to stakeholder approval.]
        </p>
      </div>
    </section>
  );
}
