import React, { useState } from 'react';
import { Calendar, Check, Phone, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { ActivityEvent, CallLog, TicketPriority } from '../types';
import { formatRelativeTime } from '../utils';
import {
  Avatar,
  btnPrimary,
  btnSecondary,
  fieldClass,
  InputLabel,
  Modal,
  PriorityLabel,
} from '../components/ui';

export function ActivitiesView() {
  const {
    state,
    currentAgent,
    openTicket,
    saveTask,
    toggleTaskComplete,
    deleteTask,
    addCallLog,
    addEvent,
    confirm,
  } = useWorkspace();

  const [tab, setTab] = useState<'tasks' | 'calls' | 'events'>('tasks');
  const [taskModal, setTaskModal] = useState(false);
  const [callModal, setCallModal] = useState(false);
  const [eventModal, setEventModal] = useState(false);

  const [taskForm, setTaskForm] = useState({
    title: '',
    ticketId: '',
    assigneeId: currentAgent.id,
    priority: 'Normal' as TicketPriority,
    dueDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const [callForm, setCallForm] = useState({
    customerId: state.customers[0]?.id || '',
    ticketId: '',
    direction: 'Outbound' as CallLog['direction'],
    durationMinutes: '10',
    outcome: 'Completed' as CallLog['outcome'],
    summary: '',
  });

  const [eventForm, setEventForm] = useState({
    title: '',
    date: new Date().toISOString().slice(0, 10),
    time: '14:00',
    type: 'Meeting' as ActivityEvent['type'],
    notes: '',
  });

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">Activities</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Track follow-up tasks, phone support logs, and scheduled team events.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (tab === 'tasks') setTaskModal(true);
            else if (tab === 'calls') setCallModal(true);
            else setEventModal(true);
          }}
          className={btnPrimary}
        >
          <Plus className="h-3.5 w-3.5" />
          {tab === 'tasks' ? 'New Task' : tab === 'calls' ? 'Log Call' : 'Schedule Event'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[var(--line)]">
        {(
          [
            { id: 'tasks', label: 'Tasks', count: state.tasks.length },
            { id: 'calls', label: 'Calls', count: state.calls.length },
            { id: 'events', label: 'Events', count: state.events.length },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
              tab === item.id
                ? 'border-[var(--primary)] text-[var(--primary-ink)]'
                : 'border-transparent text-[var(--ink-3)] hover:text-[var(--ink)]'
            }`}
          >
            {item.label} <span className="ml-1 font-mono-num opacity-75">{item.count}</span>
          </button>
        ))}
      </div>

      {tab === 'tasks' && (
        <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
          {state.tasks.map((task) => {
            const agent = state.agents.find((a) => a.id === task.assigneeId);
            const ticket = state.tickets.find((t) => t.id === task.ticketId);
            const done = task.status === 'Completed';
            return (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleTaskComplete(task.id)}
                    aria-label="Toggle task complete"
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      done
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                        : 'border-[var(--line-2)]'
                    }`}
                  >
                    {done && <Check className="h-3 w-3" />}
                  </button>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium ${
                        done ? 'line-through text-[var(--ink-3)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {task.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-3)]">
                      {ticket && (
                        <button
                          type="button"
                          onClick={() => openTicket(ticket.id)}
                          className="font-mono-num font-medium text-[var(--primary-ink)] hover:underline"
                        >
                          #{ticket.ticketNumber}
                        </button>
                      )}
                      {task.notes && <span>{task.notes}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3 pl-7 text-xs sm:pl-0 sm:gap-4">
                  <PriorityLabel priority={task.priority} />
                  <span className="font-mono-num text-[var(--ink-3)]">{task.dueDate}</span>
                  {agent && <Avatar name={agent.name} src={agent.avatarUrl} size={24} />}
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Delete task "${task.title}"?`,
                        description: 'This follow-up task will be removed permanently.',
                        confirmLabel: 'Delete Task',
                        tone: 'danger',
                      });
                      if (!ok) return;
                      deleteTask(task.id);
                    }}
                    aria-label="Delete task"
                    className="text-[var(--ink-3)] hover:text-[var(--red)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'calls' && (
        <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
          {state.calls.map((call) => {
            const customer = state.customers.find((c) => c.id === call.customerId);
            const agent = state.agents.find((a) => a.id === call.agentId);
            const ticket = state.tickets.find((t) => t.id === call.ticketId);
            return (
              <div
                key={call.id}
                className="flex flex-wrap items-start justify-between gap-4 px-4 py-3.5"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary-ink)]">
                    <Phone className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                      <span>{customer?.name || 'Contact'}</span>
                      <span className="text-xs font-normal text-[var(--ink-3)]">
                        {call.direction} · {call.outcome}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-2)]">{call.summary}</p>
                    <div className="mt-1 text-[11px] text-[var(--ink-3)]">
                      {agent?.name} · {formatRelativeTime(call.timestamp)}
                      {ticket && (
                        <>
                          {' · '}
                          <button
                            type="button"
                            onClick={() => openTicket(ticket.id)}
                            className="font-mono-num text-[var(--primary-ink)] hover:underline"
                          >
                            #{ticket.ticketNumber}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <span className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                  {call.durationMinutes} min
                </span>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'events' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {state.events.map((ev) => {
            const owner = state.agents.find((a) => a.id === ev.ownerId);
            return (
              <div
                key={ev.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-center justify-between text-xs text-[var(--ink-3)]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--primary-ink)]">
                    <Calendar className="h-3.5 w-3.5" />
                    {ev.type}
                  </span>
                  <span className="font-mono-num">
                    {ev.date} · {ev.time}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-bold text-[var(--ink)]">{ev.title}</h3>
                <p className="mt-1 text-xs text-[var(--ink-2)]">{ev.notes}</p>
                {owner && (
                  <div className="mt-3 flex items-center gap-2 border-t border-[var(--line)] pt-3 text-xs text-[var(--ink-3)]">
                    <Avatar name={owner.name} src={owner.avatarUrl} size={20} />
                    <span>{owner.name}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <Modal open={taskModal} onClose={() => setTaskModal(false)} title="New Task" maxWidth="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!taskForm.title.trim()) return;
            saveTask({
              title: taskForm.title.trim(),
              ticketId: taskForm.ticketId || undefined,
              assigneeId: taskForm.assigneeId,
              priority: taskForm.priority,
              status: 'Open',
              dueDate: taskForm.dueDate,
              notes: taskForm.notes.trim() || undefined,
            });
            setTaskForm({ ...taskForm, title: '', notes: '' });
            setTaskModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel required>Title</InputLabel>
            <input
              required
              value={taskForm.title}
              onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel>Assignee</InputLabel>
              <select
                value={taskForm.assigneeId}
                onChange={(e) => setTaskForm({ ...taskForm, assigneeId: e.target.value })}
                className={fieldClass}
              >
                {state.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <InputLabel>Due Date</InputLabel>
              <input
                type="date"
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <InputLabel>Linked Ticket (Optional)</InputLabel>
            <select
              value={taskForm.ticketId}
              onChange={(e) => setTaskForm({ ...taskForm, ticketId: e.target.value })}
              className={fieldClass}
            >
              <option value="">None</option>
              {state.tickets
                .filter((t) => !t.deleted)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.ticketNumber} · {t.subject}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <InputLabel>Notes</InputLabel>
            <textarea
              rows={2}
              value={taskForm.notes}
              onChange={(e) => setTaskForm({ ...taskForm, notes: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTaskModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Create Task
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={callModal} onClose={() => setCallModal(false)} title="Log Call" maxWidth="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!callForm.summary.trim()) return;
            addCallLog({
              customerId: callForm.customerId,
              ticketId: callForm.ticketId || undefined,
              agentId: currentAgent.id,
              direction: callForm.direction,
              durationMinutes: Math.max(1, Number(callForm.durationMinutes) || 1),
              outcome: callForm.outcome,
              summary: callForm.summary.trim(),
            });
            setCallForm({ ...callForm, summary: '' });
            setCallModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel>Contact</InputLabel>
            <select
              value={callForm.customerId}
              onChange={(e) => setCallForm({ ...callForm, customerId: e.target.value })}
              className={fieldClass}
            >
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <InputLabel>Direction</InputLabel>
              <select
                value={callForm.direction}
                onChange={(e) =>
                  setCallForm({ ...callForm, direction: e.target.value as CallLog['direction'] })
                }
                className={fieldClass}
              >
                <option value="Inbound">Inbound</option>
                <option value="Outbound">Outbound</option>
              </select>
            </div>
            <div>
              <InputLabel>Minutes</InputLabel>
              <input
                type="number"
                min={1}
                value={callForm.durationMinutes}
                onChange={(e) => setCallForm({ ...callForm, durationMinutes: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Outcome</InputLabel>
              <select
                value={callForm.outcome}
                onChange={(e) =>
                  setCallForm({ ...callForm, outcome: e.target.value as CallLog['outcome'] })
                }
                className={fieldClass}
              >
                <option value="Completed">Completed</option>
                <option value="Follow-up Required">Follow-up</option>
                <option value="Voicemail">Voicemail</option>
                <option value="Missed">Missed</option>
              </select>
            </div>
          </div>
          <div>
            <InputLabel required>Call Summary</InputLabel>
            <textarea
              required
              rows={3}
              value={callForm.summary}
              onChange={(e) => setCallForm({ ...callForm, summary: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCallModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Save Call Log
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={eventModal}
        onClose={() => setEventModal(false)}
        title="Schedule Event"
        maxWidth="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!eventForm.title.trim()) return;
            addEvent({
              title: eventForm.title.trim(),
              date: eventForm.date,
              time: eventForm.time,
              ownerId: currentAgent.id,
              type: eventForm.type,
              notes: eventForm.notes.trim(),
            });
            setEventForm({ ...eventForm, title: '', notes: '' });
            setEventModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel required>Event Title</InputLabel>
            <input
              required
              value={eventForm.title}
              onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div>
              <InputLabel>Date</InputLabel>
              <input
                type="date"
                value={eventForm.date}
                onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Time</InputLabel>
              <input
                type="time"
                value={eventForm.time}
                onChange={(e) => setEventForm({ ...eventForm, time: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Type</InputLabel>
              <select
                value={eventForm.type}
                onChange={(e) =>
                  setEventForm({ ...eventForm, type: e.target.value as ActivityEvent['type'] })
                }
                className={fieldClass}
              >
                <option value="Meeting">Meeting</option>
                <option value="Follow-up">Follow-up</option>
                <option value="Training">Training</option>
                <option value="Outage Review">Outage Review</option>
              </select>
            </div>
          </div>
          <div>
            <InputLabel>Agenda / Notes</InputLabel>
            <textarea
              rows={2}
              value={eventForm.notes}
              onChange={(e) => setEventForm({ ...eventForm, notes: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEventModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Schedule
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
