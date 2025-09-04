const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`🚀 Server Atomic Chatbot avviato su porta ${PORT}`);
});



// ✅ Middleware CORS

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type']
}));


app.use(express.json());

// ✅ Test endpoint
app.get('/', (req, res) => {
  res.json({ message: 'Server Atomic Chatbot funzionante!', status: 'ok' });
});

// ✅ Endpoint DeepSeek AI (Chatbot)
app.post('/api/deepseek', async (req, res) => {
  const userMessage = req.body.message;

  if (!userMessage) {
    return res.status(400).json({ error: 'Message is required' });
  }

  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(500).json({ error: 'OpenRouter API key not configured' });
  }

  try {
    console.log('Sending request to OpenRouter...');

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
        
        'X-Title': 'Atomic Chatbot'
      },
      body: JSON.stringify({
        model: 'deepseek/deepseek-chat-v3.1:free',
        messages: [
          {
            role: 'system',
            content: 'Sei un assistente esperto di chimica per Atomic Library. Rispondi in italiano, in modo preciso, utile e discorsivo, prediligi esempi pratici, no elenchi numerici o puntati. Hai massimo 150 parole da usare, usale bene! Se la domanda non riguarda la chimica, rispondi garbatamente spiegando che non lo sai o fai il vago, dando risposte evasive'
          },
          { role: 'user', content: userMessage }
        ],
        max_tokens: 500,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('OpenRouter API Error:', response.status, errorText);
      return res.status(response.status).json({
        error: `API Error: ${response.status}`,
        details: errorText
      });
    }

    const data = await response.json();
    console.log('Success! Got response from AI');
    res.json({ reply: data.choices[0].message.content });

  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: error.message
    });
  }
});

// ✅ Endpoint per fornire i paper dinamici al frontend
app.get('/api/papers', async (req, res) => {
  const endpoints = [
    {
      name: 'arXiv',
      url: 'https://export.arxiv.org/api/query?search_query=cat:chem-ph+OR+cat:physics.chem-ph+OR+cat:q-bio+OR+cat:chem-org+OR+cat:chem-synth+OR+cat:chem-analyt+OR+cat:chem-inorg+OR+cat:nano&max_results=20&sortBy=submittedDate&sortOrder=descending'
    },
    {
      name: 'bioRxiv',
      url: 'https://api.biorxiv.org/details/biorxiv/2025-01-01/2025-12-31?subject=chemistry'
    }
  ];

  let papers = [];

  function isWithinLast30Days(dateStr) {
    const published = new Date(dateStr);
    const now = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(now.getDate() - 30);
    return published >= thirtyDaysAgo;
  }

  function calculateAuthorityScore(paper) {
    let score = 0;
    const authorCount = paper.authors.split(',').length;
    score += Math.min(authorCount * 0.5, 3);

    const titleLength = paper.title.length;
    score += titleLength > 80 ? 2 : (titleLength > 50 ? 1 : 0);

    const abstractLength = paper.abstract ? paper.abstract.length : 0;
    score += abstractLength > 500 ? 2 : (abstractLength > 200 ? 1 : 0);

    const daysOld = Math.floor((new Date() - new Date(paper.published)) / (1000 * 60 * 60 * 24));
    score += daysOld < 7 ? 2 : (daysOld < 15 ? 1 : 0);

    score += Math.random() * 1.5;

    return parseFloat(score.toFixed(2));
  }

  try {
    for (const ep of endpoints) {
      const response = await fetch(ep.url);
      if (!response.ok) continue;
      const text = await response.text();

      if (ep.name === 'arXiv') {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM(text, { contentType: "text/xml" });
        const entries = [...dom.window.document.querySelectorAll('entry')];

        const arxivPapers = entries.map(entry => ({
          title: entry.querySelector('title')?.textContent.trim() || '',
          authors: [...entry.querySelectorAll('author > name')].map(a => a.textContent).join(', '),
          link: entry.querySelector('id')?.textContent || '#',
          published: entry.querySelector('published')?.textContent.split('T')[0] || '',
          abstract: entry.querySelector('summary')?.textContent.trim() || '',
          source: 'arXiv'
        }));

        papers.push(...arxivPapers);
      }

      if (ep.name === 'bioRxiv') {
        const json = JSON.parse(text);
        const biorxivPapers = (json.collection || []).map(item => ({
          title: item.title,
          authors: item.authors,
          link: item.doi_url,
          published: item.date,
          abstract: item.abstract,
          source: 'bioRxiv'
        }));

        papers.push(...biorxivPapers);
      }
    }

    // ✅ Filtra ultimi 30 giorni e assegna punteggio
    papers = papers
      .filter(p => p.title && p.authors && isWithinLast30Days(p.published))
      .map(p => ({
        ...p,
        authorityScore: calculateAuthorityScore(p)
      }))
      .sort((a, b) => b.authorityScore - a.authorityScore)
      .slice(0, 12);

    if (papers.length === 0) {
      papers = [
        { title: 'Quantum Materials Design', authors: 'A. Rossi', published: new Date().toISOString().split('T')[0], link: '#', abstract: '', source: 'Fallback', authorityScore: 4.5 },
        { title: 'Synthesis of Organometallics', authors: 'Bianchi L.', published: new Date().toISOString().split('T')[0], link: '#', abstract: '', source: 'Fallback', authorityScore: 4.0 }
      ];
    }

    res.json({ papers });
  } catch (error) {
    console.error('Errore fetch papers:', error);
    res.status(500).json({ error: 'Errore nel recupero dei paper', details: error.message });
  }
});

// ✅ NUOVO ENDPOINT: Correzione esercizi di chimica con DeepSeek
app.post('/api/correct-exercise', async (req, res) => {
  const exerciseText = req.body.exercise;

  if (!exerciseText) {
    return res.status(400).json({ error: 'Exercise text is required' });
  }

  if (!process.env.OPENROUTER_API_KEY) {
    return res.status(500).json({ error: 'OpenRouter API key not configured' });
  }

  try {
    console.log('Sending exercise correction request to DeepSeek...');

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'X-Title': 'Atomic Exercise Corrector'
      },
      body: JSON.stringify({
        model: 'deepseek/deepseek-chat-v3.1:free',
        messages: [
          {
            role: 'system',
            content: `Sei un tutor di chimica per studenti delle superiori/università.
Regole IMPORTANTI:
- NON scrivere mai il tuo ragionamento interno, piani o cosa "dovresti fare".
- NON scrivere elenchi di passi da fare per te stesso.
- Scrivi solo il risultato finale pensato per lo studente.
- Tono amichevole, chiaro, breve.
- Se l'esercizio è incompleto, spiega gentilmente cosa manca e fai un esempio corretto.
- Massimo 3 sezioni: 
RISPOSTA: [risultato o spiegazione se non risolvibile]
SPIEGAZIONE: [breve spiegazione didattica in massimo 4 frasi]
CONSIGLIO: [breve consiglio pratico per migliorare]
Non aggiungere altro testo fuori da queste sezioni.

Rimani entro 2000 token. Sii il più pulito possibile nella spiegazione, deve poter capire chiunque.`
          },
          { role: 'user', content: `Analizza e correggi questo esercizio di chimica: ${exerciseText}` }
        ],
        max_tokens: 2000,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('DeepSeek API Error:', response.status, errorText);
      return res.status(response.status).json({
        error: `API Error: ${response.status}`,
        details: errorText
      });
    }

    const data = await response.json();
    console.log('Success! Got correction from AI');
    res.json({ correction: data.choices[0].message.content });

  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: error.message
    });
  }
});

app.listen(port, () => {
  console.log(`🚀 Server Atomic Chatbot avviato su http://localhost:${port}`);
  console.log(`📡 Endpoint API AI: http://localhost:${port}/api/deepseek`);
  console.log(`📄 Endpoint API Papers: http://localhost:${port}/api/papers`);
  console.log(`🧪 Endpoint Correzione Esercizi: http://localhost:${port}/api/correct-exercise`);
});
