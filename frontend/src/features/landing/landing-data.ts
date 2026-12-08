export interface NavLinkItem {
  label: string;
  href: string;
}

export interface FeatureItem {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  mediaCaption: string;
  videoSrc?: string;
  conditionalBadge?: string;
  disclaimer?: string;
}

export interface StepItem {
  step: string;
  title: string;
  description: string;
}

export interface FAQItem {
  question: string;
  answer: string;
}

export interface TeamMember {
  name: string;
  role: string;
  workspaceContribution: string;
  linkedinUrl?: string;
}

export const navLinks: NavLinkItem[] = [
  { label: "About", href: "#about" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Features", href: "#features" },
  { label: "Contribute", href: "#contribute" },
  { label: "FAQ", href: "#faq" },
];

export const productPillars = [
  {
    title: "Practice with purpose.",
    description:
      "Choose practice exams that match your goals and focus your preparation.",
    iconName: "target" as const,
  },
  {
    title: "Learn from your answers.",
    description:
      "Review feedback and explanations to understand the reasoning behind each response.",
    iconName: "lightbulb" as const,
  },
  {
    title: "Build exam confidence.",
    description: "Review your results and see where to focus before exam day.",
    iconName: "shieldCheck" as const,
  },
];

export const howItWorksSteps: StepItem[] = [
  {
    step: "STEP 01",
    title: "Choose an exam",
    description:
      "Explore available practice exams and select the one that aligns with your learning goals.",
  },
  {
    step: "STEP 02",
    title: "Practice and learn",
    description:
      "Work through questions and strengthen your understanding through answer feedback and explanations.",
  },
  {
    step: "STEP 03",
    title: "Review and improve",
    description:
      "Evaluate your performance, revisit questions and identify areas where you can improve.",
  },
];

export const featureShowCaseItems: FeatureItem[] = [
  {
    id: "answer-feedback",
    eyebrow: "ANSWER FEEDBACK",
    title: "Understand the why.",
    description:
      "Go beyond knowing whether an answer is correct. Review feedback and explanations to strengthen your understanding of the subject matter.",
    mediaCaption: "Media: learner answers a question and receives feedback.",
    videoSrc: "/videos/answer-feedback.webm",
  },
  {
    id: "results-history",
    eyebrow: "RESULTS & HISTORY",
    title: "See how you're doing.",
    description:
      "Review your exam results and revisit previous attempts to better understand your performance.",
    mediaCaption: "Media: exam completion, results summary and exam history.",
    videoSrc: "/videos/results-and-history.mp4",
  },
  {
    id: "saved-journal",
    eyebrow: "SAVED QUESTION JOURNAL",
    title: "Make learning stick.",
    description:
      "Save questions you want to revisit and return to them as part of your ongoing learning journey.",
    mediaCaption:
      "Media: learner saves a question and opens their saved question journal.",
    videoSrc: "/videos/saved-question-journal.webm",
  },
  {
    id: "resume-practice",
    eyebrow: "RESUME PRACTICE",
    title: "Practice at your own pace.",
    description:
      "Take a break when you need to and return to your unfinished practice exam without starting over.",
    mediaCaption: "Media: learner resumes an incomplete practice exam.",
    videoSrc: "/videos/resuming-a-practice-exam.webm",
  },
  {
    id: "short-answer-ai",
    conditionalBadge: "CONDITIONAL · pending PO validation & release readiness",
    eyebrow: "SHORT ANSWER · AI-ASSISTED",
    title: "Go beyond multiple choice.",
    description:
      "Explore written-response questions and receive AI-assisted feedback to support your understanding.",
    mediaCaption:
      "Media: learner submits a short answer and receives AI-assisted feedback.",
    videoSrc: "/videos/short-answer-response-with-AI.mp4",
    disclaimer:
      "AI-assisted feedback is supporting guidance, not a guaranteed assessment. Not every question type is graded automatically.",
  },
];

export const contributorSteps: StepItem[] = [
  {
    step: "STEP 01",
    title: "Become a Contributor",
    description:
      "Register or obtain contributor access to the Practice Engine.",
  },
  {
    step: "STEP 02",
    title: "Create Questions",
    description:
      "Share your expertise by creating practice exam questions, answers and explanations.",
  },
  {
    step: "STEP 03",
    title: "Submit for Review",
    description:
      "Submit questions for administrator review and approval before publication.",
  },
];

export const faqItems: FAQItem[] = [
  {
    question: "Who is the Practice Engine for?",
    answer:
      "The Practice Engine is built for learners preparing for certification exams who want structured practice, clear explanations, and visibility into where to focus their study time.",
  },
  {
    question: "Which practice exams are available?",
    answer:
      "You can browse active exam categories in the Practice Exam catalog once signed in, with new practice sets added as contributors submit and administrators approve content.",
  },
  {
    question: "How do I start a practice exam?",
    answer:
      "Create a free learner account or log in, choose an exam from the Practice Exam catalog, and begin answering questions right away.",
  },
  {
    question: "Can I resume an unfinished exam?",
    answer:
      "Yes. Your progress is saved automatically so you can pause a session and pick up right where you left off without starting over.",
  },
  {
    question: "How does answer feedback work?",
    answer:
      "After submitting responses, you receive detailed feedback and rationales explaining why an answer is correct or incorrect so you can learn the underlying concepts.",
  },
  {
    question: "Can I save questions to review later?",
    answer:
      "Yes. You can bookmark any question into your Answer Journal to revisit explanations and reinforce concepts before exam day.",
  },
  {
    question: "Does it cost anything to use the Practice Engine?",
    answer:
      "Placeholder copy: Confirm final pricing and access details with The Job Hackers stakeholders before launch.",
  },
  {
    question: "How can I become a contributor?",
    answer:
      "Select 'Become a Contributor' to request or register for contributor access. Note that standard learner registration does not automatically grant contributor permissions.",
  },
  {
    question: "Can contributors publish questions directly?",
    answer:
      "No. Every submitted question goes through administrator review and approval before it becomes available to learners.",
  },
];

export const teamMembers: TeamMember[] = [
  {
    name: "Elizabeth Aferi",
    role: "Product Owner",
    workspaceContribution: "Product strategy, wireframes & creative direction",
    linkedinUrl: "https://www.linkedin.com/in/elizabeth-aferi/",
  },
  {
    name: "Yangchen Dema",
    role: "Scrum Master",
    workspaceContribution:
      "Scrum Master, process governance, sprint planning, agile facilitation",
    linkedinUrl: "https://www.linkedin.com/in/yangchendema/",
  },
  {
    name: "Juan Guzman",
    role: "Developer",
    workspaceContribution: "Backend infrastructure & AI functionality",
    linkedinUrl: "https://www.linkedin.com/in/juanguzman-dev/",
  },
  {
    name: "John Ezekiel",
    role: "Developer",
    workspaceContribution: "Software engineering",
    linkedinUrl: "https://www.linkedin.com/in/john-ezekiel-dev/",
  },
  {
    name: "Lilla Tóth",
    role: "Developer",
    workspaceContribution: "Front-end development & interface implementation",
    linkedinUrl: "https://www.linkedin.com/in/lillatoth216/",
  },
];

export const footerColumns = [
  {
    heading: "PRODUCT",
    links: [
      { label: "About", href: "#about" },
      { label: "How It Works", href: "#how-it-works" },
      { label: "Features", href: "#features" },
      { label: "Start Practicing", href: "/register" },
      { label: "Contribute", href: "#contribute" },
    ],
  },
  {
    heading: "ORGANIZATION",
    links: [
      { label: "The Job Hackers", href: "#about" },
      { label: "Contact", href: "#about" },
    ],
  },
  {
    heading: "RESOURCES",
    links: [
      { label: "FAQ", href: "#faq" },
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms of Use", href: "/terms" },
    ],
  },
];
