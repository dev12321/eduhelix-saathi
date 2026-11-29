// Turns finished lessons into the parent / teacher view:
// a 30-second spoken summary, strengths, weak spots and doubts to review.

function childReport(sessions, name) {
  const mine = sessions.filter((s) => s.name && s.name.toLowerCase() === name.toLowerCase());
  const lessons = mine.flatMap((s) => s.lessons).sort((a, b) => a.at.localeCompare(b.at));
  const unsure = mine.flatMap((s) => s.unsure);
  const stars = mine.reduce((n, s) => n + s.stars, 0);
  const correct = lessons.reduce((n, l) => n + l.correct, 0);
  const total = lessons.reduce((n, l) => n + l.total, 0);

  const strengths = lessons.filter((l) => l.total && l.correct / l.total >= 2 / 3).map((l) => l.title);
  const weak = lessons.filter((l) => l.total && l.correct / l.total < 2 / 3);
  const uniq = (a) => [...new Set(a)];

  let summary;
  if (!lessons.length) {
    summary = `${name} ne abhi koi lesson poora nahi kiya hai.`;
  } else {
    const topics = uniq(lessons.map((l) => l.title));
    summary = `Aaj ${name} ne ${topics.join(', ')} ke ${total} sawal kiye, ${correct} sahi.`;
    if (weak.length) summary += ` ${weak[weak.length - 1].title} mein thodi mehnat chahiye. Kal ${weak[weak.length - 1].next || weak[weak.length - 1].title} practice karein.`;
    else summary += ` Bahut accha kaam! Kal ${lessons[lessons.length - 1].next || 'agla topic'} try karein.`;
  }

  return {
    name,
    stars,
    correct,
    total,
    lessons,
    strengths: uniq(strengths),
    weakSpots: weak.map((l) => ({ title: l.title, missed: l.missed })),
    unsure,
    summary,
    lastActive: mine.map((s) => s.updatedAt).sort().pop() || null,
  };
}

function overview(sessions) {
  const names = [...new Set(sessions.filter((s) => s.name).map((s) => s.name))];
  return names.map((n) => childReport(sessions, n)).sort((a, b) => String(b.lastActive).localeCompare(String(a.lastActive)));
}

module.exports = { childReport, overview };
