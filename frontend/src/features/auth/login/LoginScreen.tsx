import PageHeader from "@/components/layouts/PageHeader";
import VerifiedNotice from "./VerifiedNotice";
import LoginForm from "./LoginForm";

const highlights = [
  "Practice from approved question sets",
  "Review your responses and correct answers",
  "Track past attempts over time",
];

export default function LoginScreen() {
  return (
    <div className="min-h-screen bg-brand-surface px-4 py-6 text-brand-text sm:px-6 lg:px-8 lg:py-7">
      <section className="mx-auto w-full max-w-280 space-y-6">
        <PageHeader
          title="Your practice workspace"
          subtitle="Sign in to access exams and retain your attempt history."
        />

        <VerifiedNotice />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <article className="flex flex-col justify-between rounded-2xl bg-[#14133d] bg-[radial-gradient(circle_at_85%_95%,rgba(108,102,226,0.32),transparent_52%),linear-gradient(180deg,#14133d_0%,#1d1c5e_55%,#282678_100%)] p-6 text-white shadow-sm sm:p-8 lg:col-span-5">
            <div>
              <span className="inline-flex items-center rounded-full border border-brand-accent bg-brand-accent px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-text">
                Practice Exam Engine
              </span>

              <h2 className="mt-4 text-2xl font-bold tracking-tight text-white">
                Practice, learn, repeat.
              </h2>
              <p className="mt-3 text-sm leading-6 text-white/80">
                Prepare for your next certification with relevant questions,
                clear feedback, and a record of what you have learned.
              </p>

              <ul className="mt-6 space-y-3.5 text-sm text-white/90">
                {highlights.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-accent text-brand-text">
                      <svg
                        className="size-3.5"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2.5"
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-8 border-t border-white/15 pt-4 text-xs text-white/70">
              Focused, self-paced exam readiness with full attempt history.
            </div>
          </article>

          <article className="rounded-2xl border border-brand-border/80 bg-white p-6 text-brand-text shadow-sm sm:p-8 lg:col-span-7">
            <LoginForm />
          </article>
        </div>
      </section>
    </div>
  );
}
