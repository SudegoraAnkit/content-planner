import Dexie from 'dexie';

// 📚 Initialize Dexie IndexedDB (Local-First database)
export const db = new Dexie('YouTubeContentPlannerDB');

// Define database schema
db.version(3).stores({
  users: '++id, &username',
  boards: '++id, userId, title, templateType, columns, fields, selectedView, createdAt',
  cards: '++id, boardId, title, status, dueDate, metadata, notes, order',
  settings: 'key, value'
});

// Helper function to seed default boards & cards for a specific user
export async function seedUserTemplates(username) {
  const now = new Date().toISOString();
  const nowStr = new Date().toISOString().split('T')[0];

  // 1. Create boards linked to this user
  const ytId = await db.boards.add({
    userId: username,
    title: '🎥 YouTube Content Planner',
    templateType: 'youtube',
    columns: ['Ideas', 'Outlining', 'Script Completed', 'Ready to Record', 'Scheduled', 'Published'],
    fields: [
      { name: 'videoType', label: 'Video Format', type: 'select', options: ['Long-Form', 'Short'] },
      { name: 'keywords', label: 'Target Keywords', type: 'text' }
    ],
    selectedView: 'kanban',
    createdAt: now
  });

  const dsaId = await db.boards.add({
    userId: username,
    title: '🧠 DSA Tracker (Java & Spring Boot)',
    templateType: 'dsa',
    columns: ['To Study', 'In Progress', 'Revise 1', 'Revise 2', 'Revise 3', 'Optimized'],
    fields: [
      { name: 'difficulty', label: 'Difficulty', type: 'select', options: ['Easy', 'Medium', 'Hard'] },
      { name: 'problemLink', label: 'Problem Link', type: 'text' }
    ],
    selectedView: 'kanban',
    createdAt: now
  });

  const learnId = await db.boards.add({
    userId: username,
    title: '🎓 Course & Syllabus Architect',
    templateType: 'learning',
    columns: ['To Learn', 'Understanding', 'Practicing', 'Mastered'],
    fields: [
      { name: 'learningPhase', label: 'Core Concept Phase', type: 'select', options: ['Concept Outlining', 'Syllabus Prepped', 'Practice Projects', 'Mastered'] }
    ],
    selectedView: 'list',
    createdAt: now
  });

  // 2. Create cards linked to these boards
  await db.cards.bulkAdd([
    {
      boardId: ytId,
      title: 'Odoo ORM Secrets जो कोई नहीं बताता 🤫',
      status: 'Script Completed',
      dueDate: nowStr,
      notes: 'ORM methods mapping: mapped() and filtered() optimization.',
      metadata: { videoType: 'Long-Form', keywords: 'odoo orm, python backend' },
      order: 0
    },
    {
      boardId: ytId,
      title: 'Python Ka Ye Trick Kisi Ne Nahi Bataya 🔥',
      status: 'Ready to Record',
      dueDate: nowStr,
      notes: 'Python f-string debug formatting trick.',
      metadata: { videoType: 'Short', keywords: 'python tricks, f-string' },
      order: 1
    },
    {
      boardId: dsaId,
      title: 'Optimize Least Recently Used (LRU) Cache 🗄️',
      status: 'Attempted',
      dueDate: nowStr,
      notes: 'Double linked list + Hash map setup in Java.',
      metadata: { difficulty: 'Hard', problemLink: 'https://leetcode.com/problems/lru-cache/' },
      order: 0
    },
    {
      boardId: learnId,
      title: 'System Boundary & API Contract Design',
      status: 'Mastered',
      dueDate: nowStr,
      notes: 'Mapping system analysis functional limits to JSON contracts.',
      metadata: { learningPhase: 'Mastered' },
      order: 0
    }
  ]);
}
