import { CONTACT_EMAIL, contactMailto } from "@/lib/contact";
import { participation } from "./participation";

export const faqCategories = [
  { id: "eligibility", label: "Eligibility & Teams" },
  { id: "registration", label: "Registration" },
  { id: "submissions", label: "Submissions & Selection" },
  { id: "payments", label: "Fees" },
  { id: "event", label: "Event Details" },
] as const;
export type FaqCategory = typeof faqCategories[number]["id"];
// Preserve the terminal's four existing illustrated information sources.
export type FaqSignalCategory = "registration" | "submission" | "selection" | "payment";

type AnswerPart = { text: string; href?: string; strong?: boolean; breakBefore?: boolean };
type FaqItem = { id: string; category: FaqCategory; signalCategory: FaqSignalCategory; question: string; answer: AnswerPart[] };

// Answers follow the currently confirmed wHACKiest 2026 event workflow.
export const faqItems: FaqItem[] = [
  { id: "event-level", category: "event", signalCategory: "selection", question: "At which level is this hackathon conducted?", answer: [{ text: "It’s a national-level, 24-hour offline hackathon hosted by CodeRIT at Ramaiah Institute of Technology, Bengaluru, open to 1st, 2nd and 3rd year students from across India." }] },
  { id: "team-size", category: "eligibility", signalCategory: "registration", question: "How many members can participate in a team?", answer: [{ text: "Teams can consist of 2–4 members. Solo entries are not accepted. All members must be 1st, 2nd or 3rd year students from the same college, though they may be from different branches or years, and a participant cannot be part of more than one team." }] },
  { id: "what-to-build", category: "submissions", signalCategory: "submission", question: "What can we build?", answer: [{ text: "Participants can choose from the officially announced hackathon tracks and problem statements. Check " }, { text: "Announcements", href: "/announcements" }, { text: " for the latest information." }] },
  { id: "eligibility", category: "eligibility", signalCategory: "submission", question: "What is the qualification to participate?", answer: [{ text: "wHACKiest is open to 1st, 2nd and 3rd year undergraduate engineering students. Every participant must carry their college ID card to the venue." }] },
  { id: "registration-process", category: "registration", signalCategory: "registration", question: "How do we register for wHACKiest 2026?", answer: [
    { text: "Registration takes place on " }, { text: "Devnovate", href: participation.registrationHref }, { text: ", our official hackathon registration platform. The team leader creates a team, generates an invite code or link, and invites the other members. Devnovate automatically fetches each participant’s profile information. Teams must also answer the custom registration questions, including the required idea PPT. Registration closes on 24 November 2026 at 11:59 PM IST." },
  ] },
  { id: "submission-deliverables", category: "submissions", signalCategory: "submission", question: "What do we need to submit by 24 November?", answer: [
    { text: "Submit these three things on Devnovate before 24 November 2026, 11:59 PM IST:" },
    { text: "1. PPT:", strong: true, breakBefore: true }, { text: " a Google Drive link to your solution, made with the official template." },
    { text: "2. Video pitch:", strong: true, breakBefore: true }, { text: " a 3–5 minute YouTube link (public or unlisted) explaining your PPT and idea." },
    { text: "3. GitHub repository link:", strong: true, breakBefore: true }, { text: " your project's repository." },
    { text: "Also mention your chosen track number on Devnovate.", breakBefore: true },
  ] },
  { id: "idea-ppt", category: "submissions", signalCategory: "submission", question: "When and how do we submit our idea PPT?", answer: [{ text: "Submit your PPT on Devnovate by 24 November 2026, 11:59 PM IST, along with your video pitch and GitHub repository link. Use the official PPT template and don't add extra slides. Name the file TeamName_TrackNumber (for example, CodeRIT_Track1), upload it to Google Drive, set access to \"Anyone with the link can view\", and submit the link." }] },
  { id: "ppt-naming", category: "submissions", signalCategory: "submission", question: "How should we name and share our PPT file?", answer: [{ text: "Name it TeamName_TrackNumber (for example, CodeRIT_Track1), upload it to Google Drive, and set access to \"Anyone with the link can view\". Use only the official template, with no extra slides." }] },
  { id: "video-pitch", category: "submissions", signalCategory: "submission", question: "What should the video pitch cover?", answer: [{ text: "A 3–5 minute video that walks through your PPT and explains your problem, your solution and its technical architecture. Upload it to YouTube as public or unlisted and submit the link on Devnovate." }] },
  { id: "prototype-round-1", category: "submissions", signalCategory: "submission", question: "Do we need a working prototype or website for the first round?", answer: [{ text: "Your implementation doesn't need to be complete or production-ready, but submitting a GitHub repository is compulsory. A basic working demonstration is enough to help evaluators understand your concept and its core functionality. Judging focuses mainly on your understanding of the problem, the thinking behind your solution, and how clearly you present it, not on how much you've built." }] },
  { id: "no-code-rule", category: "submissions", signalCategory: "submission", question: "Is the no-code rule still in place?", answer: [{ text: "No. With the large number of registrations, the Ideathon evaluation has been strengthened, and a GitHub repository is now a compulsory deliverable. You don't need a finished product. A basic working demonstration of your core idea is enough." }] },
  { id: "repo-updates", category: "submissions", signalCategory: "submission", question: "Can we keep working on our GitHub repository after submitting?", answer: [{ text: "Yes. Repositories are evaluated on Ideation day (26–27 November), so you can keep working on and improving your project until then." }] },
  { id: "ideathon-judging", category: "submissions", signalCategory: "selection", question: "How will the Ideathon round be judged?", answer: [{ text: "The main focus is your understanding of the problem statement, the thinking behind your solution, and how well you present and communicate it. Our industry evaluators asked teams to build MVPs so all teams can be judged fairly, but your approach, reasoning and presentation count for more than how much you've implemented." }] },
  { id: "ideation-presentation", category: "submissions", signalCategory: "selection", question: "Will there be an ideation presentation?", answer: [{ text: "Yes. On 26–27 November 2026, registered teams take part in an online ideation presentation round, presenting their ideas and proposed solutions to the evaluation panel. Based on the evaluation, shortlisted teams, announced on 28 November, advance to the offline hackathon." }] },
  { id: "format-duration", category: "event", signalCategory: "selection", question: "Is the hackathon offline and how long does it last?", answer: [{ text: "Registration, PPT submission and the ideation presentation (26–27 November) take place online. Shortlisted teams take part in the offline 24-hour hackathon at Ramaiah Institute of Technology, Bengaluru, on 1–2 December 2026." }] },
  { id: "perks", category: "event", signalCategory: "selection", question: "What is the prize pool of wHACKiest 2026?", answer: [
    { text: "The total prize pool is ₹1,50,000 (1.5 Lakhs). Prize distribution and special award details will be announced through the official website and " }, { text: "Announcements", href: "/announcements" }, { text: ". For selection updates, visit " }, { text: "Shortlisted Teams", href: "/Offline-Finale-shortlisted" }, { text: " when results are announced." },
  ] },
  { id: "sponsor-prizes", category: "event", signalCategory: "selection", question: "Are there any sponsor prizes?", answer: [{ text: "Yes. Teams that use ElevenLabs or AWS in their architecture qualify for special sponsor prizes on hack day." }] },
  { id: "participation-fee", category: "payments", signalCategory: "payment", question: "Is there any registration fee to participate in wHACKiest 2026?", answer: [
    { text: "Registration and the ideathon round are free. Only teams shortlisted from the ideathon pay a participation fee of ₹100 per participant to confirm their spot at the 24-hour offline hackathon. The RSVP and payment link will be emailed to shortlisted teams." },
  ] },
  { id: "shortlisted-teams", category: "event", signalCategory: "selection", question: "How will shortlisted teams be informed?", answer: [{ text: "Teams can check their selection status on the " }, { text: "Shortlisted Teams page", href: "/Offline-Finale-shortlisted" }, { text: " when results are announced on 28 November 2026. Further instructions regarding confirmation and offline participation will be communicated through official channels." }] },
  { id: "organizer-help", category: "event", signalCategory: "registration", question: "Whom should I contact for any queries regarding wHACKiest 2026?", answer: [
    { text: "For any queries or assistance regarding registration, participation or the event, feel free to contact our student coordinators:" },
    { text: "• Mishka Tiwari", strong: true, breakBefore: true }, { text: " – Student Coordinator" },
    { text: "Phone: ", breakBefore: true }, { text: "+91 8218934580", href: "tel:+918218934580" },
    { text: "• Kamal Karteek U", strong: true, breakBefore: true }, { text: " – Student Coordinator" },
    { text: "Phone: ", breakBefore: true }, { text: "+91 9108055864", href: "tel:+919108055864" },
    { text: "Email: ", strong: true, breakBefore: true }, { text: CONTACT_EMAIL, href: contactMailto() },
  ] },
];

export const faqContent = {
  label: "FAQ / HELP CENTER",
  title: "GOT QUESTIONS?",
  subtitle: "A few answers before your next move.",
  // the official CodeRIT address, from the wHACKiest 2026 brochure
  contactHref: contactMailto() as string | null,
};
