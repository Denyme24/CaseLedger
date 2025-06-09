"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  User,
  Tag,
  FileText,
  ThumbsUp,
  Eye,
} from "lucide-react";
import { motion } from "framer-motion";
import { getAuthState } from "@/utils/auth";
import { ICaseSummary } from "@/models/CaseSummary";

interface SummaryPageProps {
  params: {
    id: string;
  };
}

function SummaryPage({ params }: SummaryPageProps) {
  const router = useRouter();
  const [summary, setSummary] = useState<
    (ICaseSummary & { author: { name: string; email: string } }) | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const authState = getAuthState();

  useEffect(() => {
    const fetchSummary = async () => {
      try {
        if (!authState?.token) {
          router.push("/login");
          return;
        }

        const response = await fetch(`/api/summaries/${params.id}`, {
          headers: {
            Authorization: `Bearer ${authState.token}`,
          },
        });

        if (!response.ok) {
          if (response.status === 404) {
            setError("Summary not found");
          } else {
            setError("Failed to load summary");
          }
          return;
        }

        const data = await response.json();
        setSummary(data);
      } catch (err) {
        console.error("Error fetching summary:", err);
        setError("Failed to load summary");
      } finally {
        setLoading(false);
      }
    };

    fetchSummary();
  }, [params.id, authState?.token, router]);

  if (loading) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#E3B448] mx-auto mb-4"></div>
          <p className="text-gray-300">Loading summary...</p>
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <FileText className="h-16 w-16 text-gray-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-white mb-2">
            {error || "Summary not found"}
          </h2>
          <p className="text-gray-400 mb-6">
            The summary you&apos;re looking for doesn&apos;t exist or has been
            removed.
          </p>
          <button
            onClick={() => router.push("/dashboard")}
            className="inline-flex items-center px-4 py-2 bg-[#E3B448] text-black rounded-lg hover:bg-[#E3B448]/90 transition-colors"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white pb-16 pt-24">
      {/* Background gradients */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-[#CD9A3C]/20 via-black to-black opacity-80" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,_var(--tw-gradient-stops))] from-[#E3B448]/10 via-black to-black opacity-80" />

      <div className="relative max-w-4xl mx-auto px-6">
        {/* Navigation */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-8"
        >
          <button
            onClick={() => router.push("/dashboard")}
            className="inline-flex items-center text-[#E3B448] hover:text-[#E3B448]/80 transition-colors"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </button>
        </motion.div>

        {/* Summary Content */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="bg-gradient-to-br from-[#1A1A1A] to-black rounded-2xl overflow-hidden shadow-xl border border-[#CD9A3C]/20"
        >
          <div className="p-8">
            {/* Header */}
            <div className="mb-6">
              <h1 className="text-3xl font-serif font-bold text-white mb-4">
                {summary.title}
              </h1>

              <div className="flex flex-wrap items-center gap-4 text-sm text-gray-400 mb-4">
                <div className="flex items-center">
                  <User className="h-4 w-4 mr-2" />
                  {summary.author.name}
                </div>
                <div className="flex items-center">
                  <Calendar className="h-4 w-4 mr-2" />
                  {new Date(summary.createdAt).toLocaleDateString()}
                </div>
                <div className="flex items-center">
                  <FileText className="h-4 w-4 mr-2" />
                  Case ID: {summary.caseId}
                </div>
              </div>

              {/* Tags */}
              {summary.tags && summary.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-6">
                  {summary.tags.map((tag, index) => (
                    <span
                      key={index}
                      className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-[#E3B448]/20 text-[#E3B448] border border-[#CD9A3C]/30"
                    >
                      <Tag className="h-3 w-3 mr-1" />
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Content */}
            <div className="prose prose-lg prose-invert max-w-none mb-8">
              <div className="bg-black/40 rounded-xl p-6 border border-[#CD9A3C]/10">
                <div className="whitespace-pre-wrap text-gray-300 leading-relaxed">
                  {summary.content}
                </div>
              </div>
            </div>

            {/* PDF Link */}
            {summary.pdfUrl && (
              <div className="mb-6">
                <a
                  href={summary.pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center px-4 py-2 bg-[#E3B448]/20 text-[#E3B448] rounded-lg border border-[#CD9A3C]/30 hover:bg-[#E3B448]/30 transition-colors"
                >
                  <FileText className="h-4 w-4 mr-2" />
                  View PDF Document
                </a>
              </div>
            )}

            {/* Footer Stats */}
            <div className="flex items-center justify-between pt-6 border-t border-[#CD9A3C]/20">
              <div className="flex items-center space-x-6 text-sm text-gray-400">
                <div className="flex items-center">
                  <ThumbsUp className="h-4 w-4 mr-1" />
                  {summary.likes || 0} likes
                </div>
                <div className="flex items-center">
                  <Eye className="h-4 w-4 mr-1" />
                  {summary.views || 0} views
                </div>
              </div>

              <div className="text-sm text-gray-500">
                Published by {summary.author.name}
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      <style jsx global>{`
        @import url("https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&display=swap");

        .font-serif {
          font-family: "Playfair Display", serif;
        }
      `}</style>
    </div>
  );
}

export default SummaryPage;
