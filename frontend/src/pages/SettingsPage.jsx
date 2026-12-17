import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Database,
  RefreshCw,
  Laptop,
  ExternalLink,
} from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveApi, extractApiError } from '../services/api';
import { ServiceNotice } from '../components/EmptyState';

export function SettingsPage() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [seedMessage, setSeedMessage] = useState(null);
  const [seedError, setSeedError] = useState(null);
  const [seeding, setSeeding] = useState(false);

  const loadHealth = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    try {
      const res = await resolveApi.getHealth(forceRefresh).catch((e) => e?.response?.data || null);
      setHealth(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth(false);
  }, [loadHealth]);

  async function handleSeed(reset = false) {
    setSeeding(true);
    setSeedMessage(null);
    setSeedError(null);
    try {
      const res = await resolveApi.seedDemo(reset);
      setSeedMessage(
        res.seeded
          ? `Sample data loaded (${res.customersCreated} customers). Hindsight synced: ${res.hindsightSyncedCount}, unavailable: ${res.hindsightUnavailableCount}.`
          : res.message
      );
      await loadHealth(false);
    } catch (err) {
      setSeedError(extractApiError(err, 'Unable to seed sample data.'));
    } finally {
      setSeeding(false);
    }
  }

  const pg = health?.services?.postgres;
  const hindsight = health?.services?.hindsight;
  const groq = health?.services?.groq;

  return (
    <DashboardLayout
      title="Settings & System Configuration"
      description="Live PostgreSQL, Groq, and Hindsight Cloud connection verification and sample data"
      actions={
        <button
          type="button"
          onClick={() => loadHealth(true)}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border border-[#E4E5E1] bg-white hover:bg-[#F7F7F5]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Test Connections</span>
        </button>
      }
    >
      <div className="space-y-5 max-w-4xl mx-auto text-xs">
        {seedMessage && (
          <div className="px-4 py-3 rounded-md border border-[#BBD7CD] bg-[#EBF3F0] text-[#1E5645] font-medium">
            {seedMessage}
          </div>
        )}
        {seedError && <ServiceNotice variant="error" title="Seed Failed" message={seedError} />}

        {/* Live Service Status */}
        <div className="bg-white border border-[#E4E5E1] rounded-md p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[#181A1B]">Live Service Verification</h2>
            <p className="text-xs text-[#52585E] mt-0.5">
              Each integration is verified directly by the backend (<code>/api/health</code>). Keys stay strictly inside <code>backend/.env</code>.
            </p>
          </div>

          <div className="divide-y divide-[#ECEEE9] border border-[#E4E5E1] rounded-md">
            <div className="p-3.5 flex items-start justify-between gap-4">
              <div>
                <div className="font-semibold text-[#181A1B]">PostgreSQL Operational Database</div>
                <div className="text-[#52585E] mt-0.5">
                  {pg?.connected
                    ? `Online — connected to "${pg.database}" (${pg.latencyMs}ms)`
                    : pg?.error || 'Offline — run SETUP_RESOLVEIQ.bat to install & configure PostgreSQL'}
                </div>
              </div>
              {pg?.connected ? (
                <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-medium shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Online
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-rose-800 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded font-medium shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" /> Offline
                </span>
              )}
            </div>

            <div className="p-3.5 flex items-start justify-between gap-4">
              <div>
                <div className="font-semibold text-[#181A1B]">
                  Groq AI Inference
                </div>
                <div className="text-[#52585E] mt-0.5">
                  Model: <code className="font-mono">{groq?.model || 'llama-3.3-70b-versatile'}</code>
                  {groq?.connected
                    ? ` · Live API verified (${groq.latencyMs}ms)`
                    : groq?.error
                    ? ` · ${groq.error}`
                    : ' · Disconnected'}
                </div>
                {!groq?.connected && (
                  <a
                    href="https://console.groq.com/keys"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#1E5645] hover:underline mt-1 font-medium"
                  >
                    Create key at console.groq.com/keys <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              {groq?.connected ? (
                <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-medium shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-medium shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" /> Disconnected
                </span>
              )}
            </div>

            <div className="p-3.5 flex items-start justify-between gap-4">
              <div>
                <div className="font-semibold text-[#181A1B]">
                  Hindsight Persistent Memory (Vectorize)
                </div>
                <div className="text-[#52585E] mt-0.5">
                  Endpoint: <code className="font-mono">{hindsight?.baseUrl || 'https://api.hindsight.vectorize.io'}</code>
                  {hindsight?.connected
                    ? ` · Live API v${hindsight.apiVersion}`
                    : hindsight?.error
                    ? ` · ${hindsight.error}`
                    : ' · Disconnected'}
                </div>
                {!hindsight?.connected && (
                  <a
                    href="https://ui.hindsight.vectorize.io"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#1E5645] hover:underline mt-1 font-medium"
                  >
                    Get Hindsight Cloud key at ui.hindsight.vectorize.io <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              {hindsight?.connected ? (
                <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-medium shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-medium shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" /> Disconnected
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Sample Demo Data Management */}
        <div className="bg-white border border-[#E4E5E1] rounded-md p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#181A1B] flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#1E5645]" />
              <span>Hackathon Sample Data & 3-Step Memory Scenario</span>
            </h2>
            <p className="text-xs text-[#52585E] mt-1 leading-relaxed">
              Seeds clearly labeled <code>[Sample]</code> customer accounts and tickets,
              including Hannah Lindqvist&apos;s 3-interaction Okta SSO learning journey.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={seeding}
              onClick={() => handleSeed(false)}
              className="px-3.5 py-2 rounded bg-[#1E5645] text-white font-medium hover:bg-[#174436] disabled:opacity-50"
            >
              {seeding ? 'Running...' : 'Load Sample Demo Data'}
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={() => handleSeed(true)}
              className="px-3.5 py-2 rounded border border-[#E4E5E1] bg-white text-[#181A1B] font-medium hover:bg-[#F7F7F5] disabled:opacity-50"
            >
              Reset & Re-seed Sample Data
            </button>
          </div>
        </div>

        {/* Hackathon Requirement: Band AI Desktop */}
        <div className="bg-white border border-[#E4E5E1] rounded-md p-5 space-y-2">
          <h2 className="text-sm font-semibold text-[#181A1B] flex items-center gap-1.5">
            <Laptop className="w-4 h-4 text-[#1E5645]" />
            <span>Hackathon Setup Checklist — Band AI Desktop</span>
          </h2>
          <p className="text-xs text-[#52585E] leading-relaxed">
            Ensure <strong>Band AI Desktop</strong> is downloaded and installed on your laptop per hackathon rules. ResolveIQ performs live inference via Groq and persistent memory via Vectorize Hindsight Cloud directly.
          </p>
        </div>
      </div>
    </DashboardLayout>
  );
}
