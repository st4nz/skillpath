import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { MessageSquare, Sparkles, ArrowRight, CheckCircle, TrendingUp, Lightbulb, Award, RotateCcw, Quote, Send, User, HelpCircle } from 'lucide-react';
import api from '../../services/api';
import { InterviewerAvatar, TypingDots, ScoreRing } from './';
import type { InterviewEvaluation } from '../../types';

type ChatMessage = {
  type: 'question' | 'answer';
  text: string;
  feedback?: string;
};

type Props = {
  selectedRole: string;
};

const SUGGESTED_PROMPTS = [
  'Can you clarify the requirements?',
  'Could you give me a hint?',
  'What architecture tradeoffs should I focus on?',
  'Let\'s move to the next challenge',
];

function AIInterviewMode({ selectedRole }: Props) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<string>('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [userAnswer, setUserAnswer] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [starting, setStarting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');
  const [questionNumber, setQuestionNumber] = useState<number>(0);
  const [finished, setFinished] = useState<boolean>(false);
  const [evaluation, setEvaluation] = useState<InterviewEvaluation | null>(null);
  const [error, setError] = useState<string>('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory, loading, feedback]);

  const startInterview = async () => {
    setStarting(true);
    try {
      const res = await api.post('/api/mock-interview/start', { role: selectedRole });
      const initialQ = res.data.question;
      setSessionId(res.data.session_id);
      setCurrentQuestion(initialQ);
      setChatHistory([{ type: 'question', text: initialQ }]);
      setFeedback('');
      setQuestionNumber(1);
      setFinished(false);
      setEvaluation(null);
      setError('');
    } catch (err) {
      console.error('Failed to start interview:', err);
      setError('Could not start the interview. Please try again.');
    } finally {
      setStarting(false);
    }
  };

  const submitAnswer = async () => {
    if (!userAnswer.trim() || loading) return;
    setLoading(true);
    const currentQ = currentQuestion;
    const answer = userAnswer.trim();
    setError('');

    try {
      const res = await api.post('/api/mock-interview/answer', {
        session_id: sessionId,
        question: currentQ,
        answer,
        role: selectedRole,
        chat_history: chatHistory,
      });

      const nextText = res.data.response || res.data.next_question || '';
      const coachFeedback = res.data.feedback ?? '';

      setChatHistory(prev => [
        ...prev,
        { type: 'answer', text: answer },
        { type: 'question', text: nextText, feedback: coachFeedback },
      ]);
      setUserAnswer('');
      setFeedback(coachFeedback);
      setCurrentQuestion(nextText);
      setQuestionNumber(res.data.question_number ?? questionNumber + 1);
    } catch (_err) {
      setError('Could not send your answer. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const finishInterview = async () => {
    setLoading(true);
    try {
      const res = await api.post(`/api/mock-interview/finish/${sessionId}`);
      setEvaluation(res.data);
      setFinished(true);
    } catch (err) {
      console.error('Failed to finish interview:', err);
    } finally {
      setLoading(false);
    }
  };

  if (!sessionId) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        style={{
          position: 'relative', overflow: 'hidden',
          background: 'var(--color-surface)', border: '1px solid var(--color-border)',
          borderRadius: '24px', padding: '48px 32px', textAlign: 'center',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div style={{
          position: 'absolute', top: '-80px', right: '-80px', width: '240px', height: '240px',
          borderRadius: '50%', opacity: 0.06, pointerEvents: 'none',
          background: 'radial-gradient(circle, var(--color-secondary) 0%, transparent 70%)',
        }} />
        <div style={{
          width: '72px', height: '72px', borderRadius: '18px', margin: '0 auto 22px',
          background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-light))',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 8px 24px rgba(24, 24, 27,0.2)',
        }}>
          <MessageSquare size={30} style={{ color: 'white' }} />
        </div>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 12px',
          borderRadius: 'var(--radius-full)', fontSize: 'var(--text-xs)', fontWeight: 'var(--font-semibold)',
          color: 'var(--color-secondary)', background: 'rgba(220, 38, 38, 0.08)',
          border: '1px solid rgba(220, 38, 38, 0.15)', marginBottom: '16px',
        }}>
          <Sparkles size={12} /> Interactive LLM Interviewer
        </div>
        <h3 style={{
          fontSize: '24px', fontWeight: 800, color: 'var(--color-text)', marginBottom: '10px',
          letterSpacing: 'var(--tracking-tight)',
        }}>
          Dynamic AI Technical Interview
        </h3>
        <p style={{
          fontSize: '14px', color: 'var(--color-text-muted)', lineHeight: 1.6,
          maxWidth: '460px', margin: '0 auto 28px',
        }}>
          Interviewing for the <strong style={{ color: 'var(--color-text)' }}>{selectedRole}</strong> position.
          Have a real back-and-forth conversation: answer questions, ask for clarifications or hints, and discuss tradeoffs like with a human interviewer.
        </p>
        <button
          onClick={startInterview}
          disabled={starting}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            padding: '14px 28px', borderRadius: '12px',
            background: 'var(--color-secondary)', color: 'white',
            fontSize: '15px', fontWeight: 700, border: 'none',
            cursor: starting ? 'not-allowed' : 'pointer', opacity: starting ? 0.7 : 1,
            boxShadow: 'var(--shadow-button)',
            transition: 'transform 200ms',
          }}
          onMouseDown={e => !starting && (e.currentTarget.style.transform = 'scale(0.97)')}
          onMouseUp={e => (e.currentTarget.style.transform = 'scale(1)')}
          onMouseLeave={e => (e.currentTarget.style.transform = 'scale(1)')}
        >
          {starting ? 'Connecting…' : <>Start Interview <ArrowRight size={16} /></>}
        </button>
      </motion.div>
    );
  }

  if (finished && evaluation) {
    const score = evaluation.score ?? 5;
    const cards = [
      { label: 'Strengths', items: evaluation.strengths || [], icon: TrendingUp, tone: 'success' },
      { label: 'Areas to improve', items: evaluation.weaknesses || [], icon: Lightbulb, tone: 'warning' },
      { label: 'Recommendations', items: evaluation.recommendations || [], icon: Award, tone: 'primary' },
    ];
    const toneColor: Record<string, { bg: string; bd: string; tx: string }> = {
      success: { bg: 'var(--green-50)', bd: 'var(--green-200)', tx: 'var(--color-success)' },
      warning: { bg: 'var(--orange-50)', bd: 'var(--orange-200)', tx: 'var(--color-warning)' },
      primary: { bg: 'var(--navy-50)', bd: 'var(--navy-200)', tx: 'var(--color-primary)' },
    };
    return (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        style={{ textAlign: 'center' }}
      >
        <div style={{
          background: 'var(--color-surface)', border: '1px solid var(--color-border)',
          borderRadius: '24px', padding: '36px 28px', maxWidth: '640px', margin: '0 auto 20px',
          boxShadow: 'var(--shadow-card)',
        }}>
          <div style={{
            width: '56px', height: '56px', borderRadius: '16px', margin: '0 auto 18px',
            background: 'var(--green-50)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <CheckCircle size={28} style={{ color: 'var(--color-success)' }} />
          </div>
          <h3 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--color-text)', marginBottom: '4px', letterSpacing: 'var(--tracking-tight)' }}>
            Interview Complete
          </h3>
          <p style={{ fontSize: '13px', color: 'var(--color-text-muted)', marginBottom: '24px' }}>
            Here's how you did as a {selectedRole}.
          </p>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '28px', flexWrap: 'wrap' }}>
            <ScoreRing score={score} />
            <div style={{ maxWidth: '320px', textAlign: 'left' }}>
              <p style={{ fontSize: '14px', lineHeight: 1.7, color: 'var(--color-text-muted)', margin: 0 }}>
                {evaluation.summary || 'Thank you for practicing. Keep going — every interview makes the next one easier.'}
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', maxWidth: '640px', margin: '0 auto 20px' }}>
          {cards.map(({ label, items, icon: Icon, tone }) => (
            <div key={label} style={{
              background: 'var(--color-surface)', border: '1px solid var(--color-border)',
              borderRadius: '16px', padding: '18px', textAlign: 'left',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <span style={{
                  width: '28px', height: '28px', borderRadius: '8px', display: 'inline-flex',
                  alignItems: 'center', justifyContent: 'center',
                  background: toneColor[tone].bg, color: toneColor[tone].tx,
                }}>
                  <Icon size={15} />
                </span>
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-text)' }}>{label}</span>
              </div>
              {items.length ? (
                <ul style={{ margin: 0, paddingLeft: '16px' }}>
                  {items.map((it, i) => (
                    <li key={i} style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--color-text-muted)', marginBottom: '4px' }}>{it}</li>
                  ))}
                </ul>
              ) : (
                <p style={{ fontSize: '13px', color: 'var(--color-text-light)', margin: 0 }}>—</p>
              )}
            </div>
          ))}
        </div>

        <button
          onClick={startInterview}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            padding: '12px 22px', borderRadius: '12px',
            background: 'var(--color-surface)', border: '1px solid var(--color-border)',
            color: 'var(--color-text)', fontSize: '14px', fontWeight: 600, cursor: 'pointer',
          }}
        >
          <RotateCcw size={14} /> Start New Interview
        </button>
      </motion.div>
    );
  }

  const progress = Math.min(questionNumber / 6, 1);

  return (
    <div className="mi-room" style={{
      display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 220px', gap: '20px', alignItems: 'start',
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div style={{
          flex: 1, overflowY: 'auto', padding: '20px',
          background: 'var(--color-surface)', borderRadius: '18px',
          border: '1px solid var(--color-border)', marginBottom: '16px', minHeight: '420px', maxHeight: '60vh',
          boxShadow: 'var(--shadow-card)',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {chatHistory.map((msg, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {msg.type === 'question' ? (
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    <InterviewerAvatar size={34} />
                    <div style={{ maxWidth: '85%' }}>
                      <div style={{
                        padding: '14px 18px', borderRadius: '4px 16px 16px 16px',
                        background: 'var(--color-bg)', color: 'var(--color-text)',
                        border: '1px solid var(--color-border)', fontSize: '14px', lineHeight: 1.65,
                      }}>
                        {msg.text}
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--color-text-light)', marginLeft: '4px', fontWeight: 600 }}>
                        Interviewer
                      </span>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', flexDirection: 'row-reverse' }}>
                    <div style={{
                      width: '34px', height: '34px', borderRadius: '10px', flexShrink: 0,
                      background: 'var(--color-secondary)', color: 'white',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <User size={18} />
                    </div>
                    <div style={{ maxWidth: '85%' }}>
                      <div style={{
                        padding: '14px 18px', borderRadius: '16px 4px 16px 16px',
                        background: 'linear-gradient(135deg, var(--color-secondary), var(--color-secondary-dark))',
                        color: 'white', fontSize: '14px', lineHeight: 1.65,
                      }}>
                        {msg.text}
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--color-text-light)', marginRight: '4px', fontWeight: 600, display: 'block', textAlign: 'right' }}>
                        You
                      </span>
                    </div>
                  </div>
                )}

                {msg.feedback && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={{ marginLeft: '46px', maxWidth: '85%' }}
                    data-testid="coach-note"
                  >
                    <div style={{
                      padding: '10px 14px', borderRadius: '12px',
                      background: 'rgba(34, 197, 94, 0.08)', border: '1px dashed rgba(34, 197, 94, 0.35)',
                      fontSize: '12px', lineHeight: 1.5, color: 'var(--color-text-muted)',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                        <Quote size={12} style={{ color: 'var(--color-success)' }} />
                        <span style={{ fontWeight: 700, fontSize: '10px', color: 'var(--color-success)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Coach's note
                        </span>
                      </div>
                      {msg.feedback}
                    </div>
                  </motion.div>
                )}
              </div>
            ))}

            {loading && (
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <InterviewerAvatar size={34} />
                <div style={{
                  padding: '14px 18px', borderRadius: '4px 14px 14px 14px',
                  background: 'var(--color-bg)', border: '1px solid var(--color-border)',
                }}>
                  <TypingDots />
                </div>
              </div>
            )}

            {error && (
              <div role="alert" style={{
                padding: '10px 14px', borderRadius: '12px',
                background: 'var(--color-error-light)', color: 'var(--color-error)',
                border: '1px solid var(--color-error)', fontSize: '13px',
              }}>
                {error}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Quick prompt suggestions */}
        <div style={{
          display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '10px', marginBottom: '8px',
        }}>
          {SUGGESTED_PROMPTS.map((prompt, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setUserAnswer(prompt)}
              style={{
                flexShrink: 0, padding: '6px 12px', borderRadius: '20px',
                background: 'var(--color-surface)', border: '1px solid var(--color-border)',
                color: 'var(--color-text-muted)', fontSize: '12px', fontWeight: 500,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px',
                transition: 'all 150ms ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.borderColor = 'var(--color-secondary)';
                e.currentTarget.style.color = 'var(--color-text)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.borderColor = 'var(--color-border)';
                e.currentTarget.style.color = 'var(--color-text-muted)';
              }}
            >
              <HelpCircle size={12} /> {prompt}
            </button>
          ))}
        </div>

        <div style={{
          display: 'flex', gap: '10px', padding: '16px', background: 'var(--color-surface)',
          borderRadius: '18px', border: '1px solid var(--color-border)', boxShadow: 'var(--shadow-card)',
        }}>
          <textarea
            value={userAnswer}
            onChange={(e) => setUserAnswer(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitAnswer(); } }}
            placeholder="Type your answer, ask a question, or ask for a hint…"
            rows={2}
            style={{
              flex: 1, padding: '12px', borderRadius: '12px',
              border: '1px solid var(--color-border)', background: 'var(--color-bg)',
              color: 'var(--color-text)', fontSize: '14px', resize: 'none', outline: 'none', fontFamily: 'inherit',
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button
              onClick={submitAnswer}
              disabled={!userAnswer.trim() || loading}
              style={{
                padding: '10px 18px', borderRadius: '12px', background: 'var(--color-secondary)', color: 'white',
                border: 'none', cursor: userAnswer.trim() && !loading ? 'pointer' : 'not-allowed',
                opacity: userAnswer.trim() && !loading ? 1 : 0.5,
                display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600,
              }}
            >
              <Send size={14} /> Send
            </button>
            <button
              onClick={finishInterview}
              disabled={loading}
              style={{
                padding: '8px 16px', borderRadius: '12px', background: 'transparent', color: 'var(--color-text-muted)',
                border: '1px solid var(--color-border)', cursor: loading ? 'not-allowed' : 'pointer',
                fontSize: '12px', fontWeight: 500,
              }}
            >
              End
            </button>
          </div>
        </div>
      </div>

      <div style={{
        background: 'var(--color-surface)', border: '1px solid var(--color-border)',
        borderRadius: '18px', padding: '20px',
        boxShadow: 'var(--shadow-card)',
      }} className="mi-rail">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <InterviewerAvatar size={32} />
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-text)' }}>Interviewer</div>
            <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>{selectedRole}</div>
          </div>
        </div>

        <div style={{
          height: '6px', borderRadius: 'var(--radius-full)', background: 'var(--color-border)', overflow: 'hidden', marginBottom: '8px',
        }}>
          <motion.div
            style={{ height: '100%', background: 'var(--color-secondary)', borderRadius: 'var(--radius-full)' }}
            initial={false}
            animate={{ width: `${progress * 100}%` }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] as const }}
          />
        </div>
        <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: '20px' }}>
          Turn {questionNumber} <span style={{ color: 'var(--color-text-light)' }}>· active dialogue</span>
        </div>

        <div style={{
          fontSize: '11px', color: 'var(--color-text-light)', lineHeight: 1.6,
          borderTop: '1px solid var(--color-border)', paddingTop: '14px',
        }}>
          Talk freely with the interviewer. Answer questions, ask for hints or clarifications, and discuss tradeoffs. Click "End" anytime to get your evaluation.
        </div>
      </div>
    </div>
  );
}

export default AIInterviewMode;
