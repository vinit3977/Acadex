import * as api from './apiHandlers.js';
import * as ent from './enterpriseHandlers.js';

/**
 * Optional LLM-powered Q&A endpoint for open-ended questions when GEMINI_API_KEY
 * is set on the server environment. Direct action commands are handled cleanly
 * in the client via the REST APIs so every task works instantaneously even with
 * zero API key configured.
 */
export async function handleAssistantQuery(db, body = {}) {
  const prompt = String(body.message || '').trim();
  if (!prompt) {
    throw Object.assign(new Error('Message is required'), { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      ok: true,
      mode: 'local',
      reply: null,
    };
  }

  const dash = api.getDashboard(db, {
    session_id: body.session_id,
    school_id: body.school_id,
  });
  const insights = ent.getReportsInsights(db, {
    session_id: body.session_id,
    school_id: body.school_id,
  });

  const context = JSON.stringify({
    kpis: dash.kpis,
    std_performance: dash.std_performance,
    subject_performance: dash.subject_performance,
    top_students: dash.top_students.slice(0, 5),
    at_risk_students: dash.at_risk_students.slice(0, 5),
    insights: insights.insights,
  });

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemText = [
    'You are EduCore AI, a concise, helpful education analytics assistant inside a school management platform covering Standards 1 to 10.',
    'Answer strictly using the live database snapshot below. Format clearly with short bullets and exact numbers. Never invent student names or numbers.',
    'Snapshot:',
    context,
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        { role: 'user', parts: [{ text: `${systemText}\n\nUser question: ${prompt}` }] },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 450,
      },
    }),
  });

  if (!res.ok) {
    return { ok: true, mode: 'local', reply: null };
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) return { ok: true, mode: 'local', reply: null };

  return { ok: true, mode: 'gemini', reply: text };
}
