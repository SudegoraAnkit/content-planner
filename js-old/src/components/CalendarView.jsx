import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function CalendarView({ cards, onSelectCard }) {
  const [currentDate, setCurrentDate] = useState(new Date());

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Get the first day of the month
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  // Get total days in the month
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Prev & Next Month handlers
  const handlePrevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const handleNextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  // Generate calendar grid array
  const calendarCells = [];
  
  // Empty slots for days of prev month
  for (let i = 0; i < firstDayOfMonth; i++) {
    calendarCells.push({ isCurrentMonth: false, date: null });
  }

  // Days of current month
  for (let date = 1; date <= daysInMonth; date++) {
    const fullDateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
    calendarCells.push({ 
      isCurrentMonth: true, 
      date: date,
      dateStr: fullDateStr
    });
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800 }}>Content Calendar</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Track upload dates and due timelines visually.</p>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button className="btn btn-secondary" style={{ padding: '0.5rem' }} onClick={handlePrevMonth}>
            <ChevronLeft size={16} />
          </button>
          <span style={{ fontWeight: 700, minWidth: '120px', textAlign: 'center' }}>
            {currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </span>
          <button className="btn btn-secondary" style={{ padding: '0.5rem' }} onClick={handleNextMonth}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="calendar-container">
        {/* Day Headers */}
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
          <div key={day} className="calendar-day-header">{day}</div>
        ))}

        {/* Calendar Cells */}
        {calendarCells.map((cell, idx) => {
          let dayCards = [];
          if (cell.isCurrentMonth && cell.dateStr) {
            dayCards = cards.filter(card => card.dueDate === cell.dateStr);
          }

          return (
            <div 
              key={idx} 
              className={`calendar-cell ${!cell.isCurrentMonth ? 'different-month' : ''}`}
            >
              {cell.date && (
                <>
                  <div className="calendar-date-number">{cell.date}</div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.25rem', overflowY: 'auto' }}>
                    {dayCards.map(card => (
                      <div 
                        key={card.id} 
                        className="calendar-task-badge"
                        onClick={() => onSelectCard(card)}
                        title={card.title}
                      >
                        {card.title}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
