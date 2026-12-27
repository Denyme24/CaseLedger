"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getAuthState } from "@/utils/auth";
import { FileText, Tag, AlertCircle } from "lucide-react";
import { motion } from "framer-motion";

export default function PublishSummaryPage() {
  const router = useRouter();
  const authState = getAuthState();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [formData, setFormData] = useState({
    title: "",
    content: "",
    caseId: "",
    tags: "",
    pdfFile: null as File | null,
  });

  if (!authState?.user || authState.user.role !== "legal") {
    if (typeof window !== "undefined") router.push("/dashboard");
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const tagsArray = formData.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);

      const response = await fetch("/api/summaries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authState.token}`,
        },
        body: JSON.stringify({
          title: formData.title,
          content: formData.content,
          caseId: formData.caseId,
          tags: tagsArray,
          pdfUrl: formData.pdfFile
            ? URL.createObjectURL(formData.pdfFile)
            : undefined,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to publish summary");
      }

      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFormData((prev) => ({
        ...prev,
        pdfFile: e.target.files![0],
      }));
    }
  };

  return (
    <div className="min-h-screen bg-black text-white pb-16 pt-24">
      {/* Background gradients */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-[#CD9A3C]/20 via-black to-black opacity-80" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,_var(--tw-gradient-stops))] from-[#E3B448]/10 via-black to-black opacity-80" />

      <div className="relative max-w-4xl mx-auto px-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-12 text-center"
        >
          <div className="inline-flex items-center px-4 py-2 rounded-full bg-[#E3B448]/20 text-[#E3B448] mb-4">
            <FileText className="h-4 w-4 mr-2" />
            <span className="text-sm font-medium">Legal Publishing</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-serif font-bold text-white mb-3">
            Publish Case Summary
          </h1>
          <p className="text-gray-300 max-w-2xl mx-auto">
            Share your legal expertise and insights with your organization
          </p>
          <div className="mt-4 h-1 w-40 mx-auto bg-gradient-to-r from-transparent via-[#E3B448]/80 to-transparent"></div>
        </motion.div>

        {/* Form Container */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="bg-gradient-to-br from-[#1A1A1A] to-black rounded-2xl overflow-hidden shadow-xl border border-[#CD9A3C]/20"
        >
          {error && (
            <div className="m-8 p-4 bg-red-900/30 text-red-400 rounded-lg flex items-start border border-red-500/20">
              <AlertCircle className="h-5 w-5 mr-2 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="p-8 space-y-6">
            <div>
              <label
                htmlFor="title"
                className="block text-sm font-medium text-[#E3B448] mb-2"
              >
                Summary Title
              </label>
              <input
                type="text"
                id="title"
                value={formData.title}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, title: e.target.value }))
                }
                className="w-full px-4 py-3 bg-black/40 border border-[#CD9A3C]/20 rounded-lg focus:ring-2 focus:ring-[#E3B448]/50 focus:border-[#E3B448]/50 text-white placeholder-gray-500"
                placeholder="Enter a descriptive title"
                required
              />
            </div>

            <div>
              <label
                htmlFor="caseId"
                className="block text-sm font-medium text-[#E3B448] mb-2"
              >
                Case ID
              </label>
              <input
                type="text"
                id="caseId"
                value={formData.caseId}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, caseId: e.target.value }))
                }
                className="w-full px-4 py-3 bg-black/40 border border-[#CD9A3C]/20 rounded-lg focus:ring-2 focus:ring-[#E3B448]/50 focus:border-[#E3B448]/50 text-white placeholder-gray-500"
                placeholder="Enter the case identifier"
                required
              />
            </div>

            <div>
              <label
                htmlFor="content"
                className="block text-sm font-medium text-[#E3B448] mb-2"
              >
                Summary Content
              </label>
              <textarea
                id="content"
                value={formData.content}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, content: e.target.value }))
                }
                rows={8}
                className="w-full px-4 py-3 bg-black/40 border border-[#CD9A3C]/20 rounded-lg focus:ring-2 focus:ring-[#E3B448]/50 focus:border-[#E3B448]/50 text-white placeholder-gray-500"
                placeholder="Write your detailed case analysis here..."
                required
              />
            </div>

            <div>
              <label
                htmlFor="tags"
                className="block text-sm font-medium text-[#E3B448] mb-2"
              >
                Tags
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Tag className="h-5 w-5 text-gray-500" />
                </div>
                <input
                  type="text"
                  id="tags"
                  value={formData.tags}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, tags: e.target.value }))
                  }
                  placeholder="environmental, pollution, water-rights"
                  className="w-full pl-10 px-4 py-3 bg-black/40 border border-[#CD9A3C]/20 rounded-lg focus:ring-2 focus:ring-[#E3B448]/50 focus:border-[#E3B448]/50 text-white placeholder-gray-500"
                />
              </div>
              <p className="mt-2 text-sm text-gray-400">
                Separate tags with commas
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#E3B448] mb-2">
                Upload PDF (Optional)
              </label>
              <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-[#CD9A3C]/20 border-dashed rounded-lg bg-black/40">
                <div className="space-y-1 text-center">
                  <div className="flex text-sm text-gray-400">
                    <label
                      htmlFor="pdf-upload"
                      className="relative cursor-pointer bg-[#E3B448]/20 rounded-md font-medium text-[#E3B448] hover:text-[#E3B448]/80 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-[#E3B448]/50 px-4 py-2"
                    >
                      <span>Upload a file</span>
                      <input
                        id="pdf-upload"
                        name="pdf-upload"
                        type="file"
                        accept=".pdf"
                        className="sr-only"
                        onChange={handleFileChange}
                      />
                    </label>
                    <p className="pl-1 pt-2">or drag and drop</p>
                  </div>
                  <p className="text-xs text-gray-500">PDF up to 10MB</p>
                </div>
              </div>
              {formData.pdfFile && (
                <div className="mt-2 flex items-center text-sm text-[#E3B448]">
                  <FileText className="h-5 w-5 mr-2" />
                  {formData.pdfFile.name}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end space-x-4 pt-6 border-t border-[#CD9A3C]/20">
              <button
                type="button"
                onClick={() => router.push("/dashboard")}
                className="px-6 py-3 bg-black/40 text-gray-300 rounded-lg border border-[#CD9A3C]/20 hover:bg-[#E3B448]/10 hover:text-[#E3B448] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-3 bg-[#E3B448] text-black rounded-lg hover:bg-[#E3B448]/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium"
              >
                {loading ? "Publishing..." : "Publish Summary"}
              </button>
            </div>
          </form>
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
