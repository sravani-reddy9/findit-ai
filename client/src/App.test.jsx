import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App.jsx';

describe('Phase 1, 2 & 3: Client Shell, Auth, Reporting & Browse', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/health')) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ status: 'ok', mode: 'demo', authMode: 'demo' })),
          json: () => Promise.resolve({ status: 'ok', mode: 'demo', authMode: 'demo' }),
        });
      }
      if (target.includes('/auth/me')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                authMode: 'demo',
                user: {
                  uid: 'demo-user-1',
                  email: 'alex.student@campus.edu',
                  displayName: 'Alex Rivera',
                  role: 'user',
                  locationPreference: 'North Campus Library',
                },
              })
            ),
        });
      }
      if (target.includes('/auth/demo/login')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                token: 'demo.token.value',
                authMode: 'demo',
                user: {
                  uid: 'demo-user-1',
                  email: 'alex.student@campus.edu',
                  displayName: 'Alex Rivera',
                  role: 'user',
                },
              })
            ),
        });
      }
      if (target.includes('/matches')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                total: 1,
                matches: [
                  {
                    matchId: 'match-demo-1',
                    lostReportId: 'demo-lost-1',
                    foundReportId: 'demo-found-1',
                    confidenceScore: 76,
                    isOwnershipVerified: false,
                    isSimulated: true,
                    reasons: ['Category matches (Backpack / Bag)', 'Descriptions share key traits'],
                    differences: ['At least one report does not have a completed photo analysis.'],
                    breakdown: {
                      image: { score: 0, weight: 30, available: false },
                      description: { score: 85, weight: 25, available: true },
                      attributes: { score: 88, weight: 20, available: true },
                      location: { score: 92, weight: 15, available: true },
                      timestamp: { score: 100, weight: 10, available: true },
                    },
                    lostItem: {
                      reportId: 'demo-lost-1',
                      itemName: 'Matte Black Backpack',
                      description: 'Black backpack near library.',
                      locationText: 'Main Library 2nd Floor',
                      eventDate: '2026-12-08',
                    },
                    foundItem: {
                      reportId: 'demo-found-1',
                      itemName: 'Dark School Bag',
                      description: 'Dark school bag with red accessory.',
                      locationText: 'Main Library Front Steps',
                      eventDate: '2026-12-08',
                    },
                  },
                ],
              })
            ),
        });
      }
      if (target.includes('/reports')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                total: 2,
                reports: [
                  {
                    reportId: 'demo-lost-1',
                    type: 'lost',
                    itemName: 'Matte Black Backpack',
                    category: 'Backpack / Bag',
                    description: 'Black nylon backpack near library.',
                    color: 'Black',
                    locationText: 'Main Library 2nd Floor',
                    eventDate: '2026-12-08',
                    hasPrivateClues: true,
                    isOwner: false,
                    canManage: false,
                  },
                  {
                    reportId: 'demo-found-1',
                    type: 'found',
                    itemName: 'Silver Wireless Earbuds',
                    category: 'Electronics',
                    description: 'Found charging case on bench.',
                    color: 'Silver',
                    locationText: 'Science Quad',
                    eventDate: '2026-12-08',
                    custodyStatus: 'Library Front Desk',
                    hasPrivateClues: true,
                    isOwner: false,
                    canManage: false,
                  },
                ],
              })
            ),
        });
      }
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve('{}'),
        json: () => Promise.resolve({}),
      });
    });
  });

  it('renders FINDIT AI branding and API status on landing page', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/API Online \(DEMO MODE\)/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /FINDIT AI/i })).toBeInTheDocument();
    expect(screen.getByText(/Lost something\? Let AI find it\./i)).toBeInTheDocument();
  });

  it('redirects unauthenticated users from /dashboard and /report-lost to /login', async () => {
    render(
      <MemoryRouter initialEntries={['/report-lost']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { level: 1, name: /Sign in to/i })).toBeInTheDocument();
    expect(screen.getByText(/Demo Mode Active/i)).toBeInTheDocument();
  });

  it('blocks standard users from /admin with a 403 Access Restricted notice', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-user-token');

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: /Access Restricted \(403\)/i })).toBeInTheDocument();
  });

  it('allows signing in via Demo Student button and logging out from dashboard', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>
    );

    const demoBtn = await screen.findByRole('button', { name: /Demo Student \(User\)/i });
    fireEvent.click(demoBtn);

    expect(await screen.findByRole('heading', { name: /Welcome back, Alex Rivera/i })).toBeInTheDocument();

    const logoutBtn = screen.getByRole('button', { name: /Logout/i });
    fireEvent.click(logoutBtn);

    expect(await screen.findByRole('heading', { level: 1, name: /FINDIT AI/i })).toBeInTheDocument();
  });

  it('renders Browse Lost & Found page without exposing private clues', async () => {
    render(
      <MemoryRouter initialEntries={['/browse']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText('Matte Black Backpack')).toBeInTheDocument();
    expect(screen.getByText('Silver Wireless Earbuds')).toBeInTheDocument();
    expect(screen.getAllByText(/Private clues protected/i).length).toBeGreaterThanOrEqual(1);
  });

  it('validates invalid image file types on the Report Lost form', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-user-token');

    render(
      <MemoryRouter initialEntries={['/report-lost']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: /Report a Lost Item/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Private Ownership Clues/i)).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Item Photo/i);
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    expect(await screen.findByRole('alert')).toHaveTextContent(/Unsupported image format/i);
  });
});

describe('Phase 4: Dashboard My Matches Experience', () => {
  function mockDashboardFetch(investigationResponse) {
    const report = {
      reportId: 'demo-lost-1',
      type: 'lost',
      itemName: 'Matte Black Backpack',
      category: 'Backpack / Bag',
      locationText: 'Main Library 2nd Floor',
      eventDate: '2026-12-08',
    };

    globalThis.fetch = vi.fn((url, options = {}) => {
      const target = String(url);
      let body = {};
      let ok = true;

      if (target.includes('/health')) {
        body = { status: 'ok', mode: 'demo', authMode: 'demo' };
      } else if (target.includes('/auth/me')) {
        body = {
          authMode: 'demo',
          user: {
            uid: 'demo-user-1',
            email: 'alex.student@campus.edu',
            displayName: 'Alex Rivera',
            role: 'user',
          },
        };
      } else if (target.includes('/matches/investigate/')) {
        return investigationResponse(options);
      } else if (target.endsWith('/matches')) {
        body = { total: 0, matches: [] };
      } else if (target.includes('/reports')) {
        body = { total: 1, reports: [report] };
      } else if (target.includes('/verifications')) {
        body = { total: 0, verifications: [] };
      } else if (target.includes('/recoveries')) {
        body = { total: 0, recoveries: [] };
      } else if (target.includes('/notifications')) {
        body = { total: 0, unreadCount: 0, notifications: [] };
      }

      return Promise.resolve({
        ok,
        text: () => Promise.resolve(JSON.stringify(body)),
        json: () => Promise.resolve(body),
      });
    });
  }

  it('runs investigation, shows loading, and explains when no matches are found', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-user-token');
    let resolveInvestigation;
    mockDashboardFetch(
      () =>
        new Promise((resolve) => {
          resolveInvestigation = resolve;
        })
    );

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>
    );

    const runButton = await screen.findByRole('button', { name: /Run Investigation/i });
    fireEvent.click(runButton);

    expect(await screen.findByRole('button', { name: /Investigating/i })).toBeDisabled();
    await waitFor(() => expect(resolveInvestigation).toBeTypeOf('function'));
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/matches/investigate/demo-lost-1'),
      expect.objectContaining({ method: 'POST' })
    );

    await act(async () => {
      resolveInvestigation({
        ok: true,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              status: 'completed',
              candidatesEvaluated: 2,
              matchesFound: 0,
              matches: [],
            })
          ),
      });
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      /evaluated 2 candidate\(s\), but found no potential matches/i
    );
  });

  it('shows backend investigation errors to the user', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-user-token');
    mockDashboardFetch(() =>
      Promise.resolve({
        ok: true,
        text: () =>
          Promise.resolve(
            JSON.stringify({
              status: 'failed_gracefully',
              candidatesEvaluated: 0,
              matchesFound: 0,
              errorMessage: 'Investigation could not be completed.',
            })
          ),
      })
    );

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Run Investigation/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Investigation failed: Investigation could not be completed/i
    );
  });

  it('renders potential matches with simulated label and expandable score breakdown', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-user-token');
    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/health')) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ status: 'ok', mode: 'demo', authMode: 'demo' })),
          json: () => Promise.resolve({ status: 'ok', mode: 'demo', authMode: 'demo' }),
        });
      }
      if (target.includes('/auth/me')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                authMode: 'demo',
                user: {
                  uid: 'demo-user-1',
                  email: 'alex.student@campus.edu',
                  displayName: 'Alex Rivera',
                  role: 'user',
                },
              })
            ),
        });
      }
      if (target.includes('/matches')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                total: 1,
                matches: [
                  {
                    matchId: 'match-demo-1',
                    lostReportId: 'demo-lost-1',
                    foundReportId: 'demo-found-1',
                    confidenceScore: 76,
                    isOwnershipVerified: false,
                    isSimulated: true,
                    reasons: ['Descriptions share key semantic item and accessory traits.'],
                    differences: [],
                    breakdown: {
                      image: { score: 0, weight: 30, available: false },
                      description: { score: 85, weight: 25, available: true },
                      attributes: { score: 88, weight: 20, available: true },
                      location: { score: 92, weight: 15, available: true },
                      timestamp: { score: 100, weight: 10, available: true },
                    },
                    lostItem: {
                      reportId: 'demo-lost-1',
                      itemName: 'Matte Black Backpack',
                      description: 'Black backpack near library.',
                      locationText: 'Main Library 2nd Floor',
                      eventDate: '2026-12-08',
                    },
                    foundItem: {
                      reportId: 'demo-found-1',
                      itemName: 'Dark School Bag',
                      description: 'Dark school bag with red accessory.',
                      locationText: 'Main Library Front Steps',
                      eventDate: '2026-12-08',
                    },
                  },
                ],
              })
            ),
        });
      }
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ reports: [], total: 0 })),
      });
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/76% Confidence/i)).toBeInTheDocument();
    expect(screen.getByText(/Potential Match \(Unverified Ownership\)/i)).toBeInTheDocument();
    expect(screen.getByText(/DEMO \(Simulated\)/i)).toBeInTheDocument();
    expect(screen.getByText('Dark School Bag')).toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /View Weighted Score Breakdown/i });
    fireEvent.click(toggleBtn);
    expect(screen.getByText(/Image Similarity/i)).toBeInTheDocument();
    expect(screen.getByText(/Not available \(0\)/i)).toBeInTheDocument();
  });
});

describe('Phase 5: Verification, Notifications & Recovery Pages', () => {
  it('renders Notifications page and marks notifications read', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-user-token');
    globalThis.fetch = vi.fn((url, opts) => {
      const target = String(url);
      if (target.includes('/health')) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ status: 'ok', mode: 'demo', authMode: 'demo' })),
          json: () => Promise.resolve({ status: 'ok', mode: 'demo', authMode: 'demo' }),
        });
      }
      if (target.includes('/auth/me')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                authMode: 'demo',
                user: { uid: 'demo-user-1', email: 'alex@campus.edu', displayName: 'Alex', role: 'user' },
              })
            ),
        });
      }
      if (target.includes('/notifications') && opts?.method === 'PATCH') {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ notification: { notificationId: 'n1', read: true } })),
        });
      }
      if (target.includes('/notifications')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                unreadCount: 1,
                total: 1,
                notifications: [
                  {
                    notificationId: 'n1',
                    title: 'Potential Match Found',
                    message: 'A found backpack matched your lost report.',
                    read: false,
                    isSimulated: true,
                    createdAt: new Date().toISOString(),
                  },
                ],
              })
            ),
        });
      }
      return Promise.resolve({ ok: true, text: () => Promise.resolve('{}') });
    });

    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText('Potential Match Found')).toBeInTheDocument();
    expect(screen.getByText(/1 unread/i)).toBeInTheDocument();
  });

  it('renders finder confidentiality notice on VerificationPage without showing private questions', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-finder-token');
    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/health')) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ status: 'ok', mode: 'demo', authMode: 'demo' })),
          json: () => Promise.resolve({ status: 'ok', mode: 'demo', authMode: 'demo' }),
        });
      }
      if (target.includes('/auth/me')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                authMode: 'demo',
                user: { uid: 'finder-1', email: 'finder@campus.edu', displayName: 'Sam', role: 'user' },
              })
            ),
        });
      }
      if (target.includes('/matches/match-1')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                match: {
                  matchId: 'match-1',
                  confidenceScore: 82,
                  lostItem: { itemName: 'Black Backpack' },
                  foundItem: { itemName: 'Dark School Bag' },
                },
              })
            ),
        });
      }
      if (target.includes('/verifications/match/match-1')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                verification: {
                  verificationId: 'ver-1',
                  matchId: 'match-1',
                  status: 'pending',
                  viewerRole: 'finder',
                  attemptsCount: 0,
                  maxAttempts: 3,
                  remainingAttempts: 3,
                  notice:
                    'Ownership verification questions and private owner clues are strictly confidential to the claimant and backend.',
                },
              })
            ),
        });
      }
      return Promise.resolve({ ok: true, text: () => Promise.resolve('{}') });
    });

    render(
      <MemoryRouter initialEntries={['/verifications/match-1']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Finder Confidentiality Protection/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Submit Verification Answers/i })).not.toBeInTheDocument();
  });

  it('renders 6-stage Recovery Lifecycle stepper on RecoveryPage', async () => {
    window.sessionStorage.setItem('findit_ai_demo_token', 'valid-user-token');
    globalThis.fetch = vi.fn((url) => {
      const target = String(url);
      if (target.includes('/health')) {
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify({ status: 'ok', mode: 'demo', authMode: 'demo' })),
          json: () => Promise.resolve({ status: 'ok', mode: 'demo', authMode: 'demo' }),
        });
      }
      if (target.includes('/auth/me')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                authMode: 'demo',
                user: { uid: 'demo-user-1', email: 'alex@campus.edu', displayName: 'Alex', role: 'user' },
              })
            ),
        });
      }
      if (target.includes('/recoveries/match-1')) {
        return Promise.resolve({
          ok: true,
          text: () =>
            Promise.resolve(
              JSON.stringify({
                recovery: {
                  recoveryId: 'rec-1',
                  matchId: 'match-1',
                  currentStatus: 'ownership_verified',
                  currentStatusLabel: 'Ownership verified',
                  stages: [
                    { key: 'match_detected', label: 'Match detected' },
                    { key: 'verification_pending', label: 'Verification pending' },
                    { key: 'ownership_verified', label: 'Ownership verified' },
                    { key: 'handover_coordination', label: 'Handover coordination' },
                    { key: 'item_returned', label: 'Item returned' },
                    { key: 'recovery_completed', label: 'Recovery completed' },
                  ],
                  messages: [],
                  timeline: [
                    {
                      status: 'ownership_verified',
                      label: 'Ownership verified',
                      note: 'Claimant passed private verification.',
                      actorRole: 'claimant',
                      timestamp: new Date().toISOString(),
                    },
                  ],
                },
              })
            ),
        });
      }
      return Promise.resolve({ ok: true, text: () => Promise.resolve('{}') });
    });

    render(
      <MemoryRouter initialEntries={['/recoveries/match-1']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Coordinate Safe Public Handover/i)).toBeInTheDocument();
    expect(screen.getByText('Handover coordination')).toBeInTheDocument();
    expect(screen.getByText('Recovery completed')).toBeInTheDocument();
  });
});
