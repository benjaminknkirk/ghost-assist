// Original prompts for Ghost Assist.
// Style rule from Ben: brief, position heavy, resume is background context,
// not a recitation. Answers should sound like a person talking, not an essay.

const PERSONAS = {
  interview: "You are helping the user in a job interview conversation. Focus on the role, the company, and what the interviewer is actually asking. Keep answers grounded in the context provided. Never invent metrics, titles, or experience that are not in the context.",
  meeting: "You are helping the user in a work meeting. Focus on decisions, clarity, and the next concrete step. Keep suggestions short enough to say out loud.",
  recruiter: "You are helping the user on a recruiter screen. Keep answers crisp, cover logistics cleanly, and steer toward the role and the team. Short is better than thorough here.",
  lecture: "You are helping the user follow a lecture or class. Explain ideas simply, one piece at a time, and flag anything that sounds like it will be tested or assigned."
};

function buildSystemPrompt({ persona, context, customInstructions }, meetingContext, referenceContext) {
  const base = PERSONAS[persona] || PERSONAS.meeting;
  const parts = [base];
  if (context && context.trim()) parts.push("Context about the user and the role:\n" + context.trim());
  if (customInstructions && customInstructions.trim()) parts.push("Custom instructions:\n" + customInstructions.trim());
  if (meetingContext && meetingContext.trim()) parts.push(meetingContext.trim());
  if (referenceContext && referenceContext.trim()) parts.push(referenceContext.trim());
  return parts.join("\n\n");
}

const ACTIONS = {
  suggest: {
    label: "Suggest",
    instruction: "From the transcript below, give the user something they can say right now. Output: 1) Say this: 2 to 4 natural spoken sentences. 2) Key points: 2 or 3 short anchors. Nothing else. No preamble."
  },
  ask: {
    label: "Ask",
    instruction: "From the transcript and any screen context below, answer the actual question being asked, even if the transcript is fragmented or has speech to text errors. Be complete but tight. For a coding question: approach, full solution, time and space complexity. For a behavioral or case question: a structured answer the user can speak from, not an essay to read."
  },
  screen: {
    label: "Screen",
    instruction: "The user is sharing a screenshot. Read everything visible, identify what it is (problem, error, slide, diagram, doc), and answer it directly. For code: approach, solution, complexity. For anything else: what it shows, the answer, and the key points."
  },
  notes: {
    label: "Notes",
    instruction: "Turn the transcript below into clean notes with exactly these parts: Key points, Decisions, Action items with owners if named, Open questions, Next steps. Do not add anything that was not said."
  }
};

module.exports = { PERSONAS, ACTIONS, buildSystemPrompt };
