"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Camera, X, CheckCircle, AlertTriangle, ScanBarcode, Video, VideoOff } from "lucide-react";

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
  expectedCode?: string;
}

export function BarcodeScannerModal({
  isOpen,
  onClose,
  onScan,
  title = "Scan Barcode / SKU",
  expectedCode,
}: BarcodeScannerModalProps) {
  const [manualInput, setManualInput] = useState("");
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<boolean>(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const cooldownRef = useRef<number>(0);

  const processScan = useCallback(
    (code: string) => {
      const trimmed = code.trim();
      if (!trimmed) return;

      setLastScanned(trimmed);

      try {
        const ctx = new (
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        )();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (expectedCode && trimmed.toLowerCase() !== expectedCode.toLowerCase()) {
          setMismatch(true);
          osc.frequency.setValueAtTime(220, ctx.currentTime);
          osc.type = "sawtooth";
          gain.gain.setValueAtTime(0.3, ctx.currentTime);
          osc.start();
          osc.stop(ctx.currentTime + 0.3);
        } else {
          setMismatch(false);
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.type = "sine";
          gain.gain.setValueAtTime(0.2, ctx.currentTime);
          osc.start();
          osc.stop(ctx.currentTime + 0.15);
        }
      } catch {}

      onScan(trimmed);
    },
    [expectedCode, onScan]
  );

  function stopCamera() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function startCamera() {
    setCameraError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access requires HTTPS or localhost with browser camera permission.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });

      type BarcodeDetectorInstance = {
        detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
      };
      const BarcodeDetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorInstance;
        }
      ).BarcodeDetector;
      if (!BarcodeDetectorCtor) {
        setCameraError(
          "Live webcam feed active! Native BarcodeDetector API is unavailable in this browser — use laser scanner or manual entry below."
        );
        return;
      }

      const detector = new BarcodeDetectorCtor({
        formats: ["code_128", "code_39", "ean_13", "ean_8", "upc_a", "qr_code"],
      });

      const scanFrame = async () => {
        if (!videoRef.current || !streamRef.current) return;
        if (videoRef.current.readyState >= 2 && Date.now() - cooldownRef.current > 900) {
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              cooldownRef.current = Date.now();
              processScan(barcodes[0].rawValue);
            }
          } catch {
            // Frame decode skipped
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err: unknown) {
      const errName = err instanceof Error ? err.name : "";
      setCameraError(
        errName === "NotAllowedError"
          ? "Camera permission denied. Allow camera access in your browser site settings."
          : "No webcam detected. Connect a USB laser scanner or type SKU below."
      );
      stopCamera();
    }
  }

  // Cleanup camera whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCameraError(null);
    }
    return () => stopCamera();
  }, [isOpen]);

  // Listen for physical hardware keyboard-wedge barcode scanner input
  useEffect(() => {
    if (!isOpen) return;

    let buffer = "";
    let lastKeyTime = Date.now();

    function handleKeyDown(e: KeyboardEvent) {
      const tag = ((e.target as HTMLElement)?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;

      const now = Date.now();
      if (now - lastKeyTime > 100) {
        buffer = "";
      }
      lastKeyTime = now;

      if (e.key === "Enter") {
        if (buffer.length > 2) {
          processScan(buffer);
          buffer = "";
        }
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, processScan]);

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    processScan(manualInput);
    setManualInput("");
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl space-y-5 text-black">
        <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
          <div className="flex items-center gap-2 font-bold text-black">
            <ScanBarcode className="h-5 w-5 text-black" />
            <span>{title}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold border transition-colors ${
                cameraActive
                  ? "border-red-300 text-red-600 bg-white"
                  : "border-black bg-black text-white"
              }`}
            >
              {cameraActive ? (
                <VideoOff className="h-3.5 w-3.5" />
              ) : (
                <Video className="h-3.5 w-3.5" />
              )}
              <span>{cameraActive ? "Stop Camera" : "Start Webcam"}</span>
            </button>
            <button
              onClick={onClose}
              className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewfinder Target / Live Webcam */}
        <div className="relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-400 bg-black min-h-[220px] text-center overflow-hidden">
          {cameraActive ? (
            <>
              <video ref={videoRef} playsInline muted className="w-full h-[220px] object-cover" />
              <div className="absolute inset-x-8 top-1/2 h-0.5 bg-red-500 shadow-[0_0_8px_#ef4444] animate-pulse pointer-events-none" />
            </>
          ) : (
            <div className="p-8 flex flex-col items-center">
              <div className="absolute inset-x-8 top-1/2 h-0.5 bg-red-500 shadow-[0_0_8px_#ef4444] animate-pulse" />
              <Camera className="h-10 w-10 text-white/50 mb-3" />
              <p className="text-xs text-white/90 font-medium max-w-[230px]">
                Click &ldquo;Start Webcam&rdquo; for camera scanning, or scan directly with a
                handheld laser scanner
              </p>
            </div>
          )}

          {expectedCode && (
            <div className="absolute bottom-2 rounded-full bg-black/75 px-3 py-1 text-[11px] font-mono text-white">
              Target SKU: <strong>{expectedCode}</strong>
            </div>
          )}
        </div>

        {cameraError && (
          <div className="rounded-lg border border-orange-300 bg-white p-2.5 text-[11px] text-orange-700 font-medium">
            {cameraError}
          </div>
        )}

        {lastScanned && (
          <div
            className={`flex items-center gap-2 p-3 rounded-lg text-xs border ${
              mismatch
                ? "border-red-300 bg-white text-red-600"
                : "border-green-300 bg-white text-green-700"
            }`}
          >
            {mismatch ? (
              <>
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>MISMATCH WARNING:</strong> Scanned {lastScanned} does not match expected{" "}
                  {expectedCode}
                </span>
              </>
            ) : (
              <>
                <CheckCircle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>Verified:</strong> Scanned {lastScanned} successfully
                </span>
              </>
            )}
          </div>
        )}

        {/* Manual Keyboard Fallback */}
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            placeholder="Type barcode/SKU manually..."
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-black placeholder:text-zinc-400 focus:outline-none focus:border-black font-mono"
          />
          <button
            type="submit"
            className="rounded-lg bg-black px-4 py-2 text-xs font-bold text-white hover:bg-zinc-800 transition-colors"
          >
            Confirm
          </button>
        </form>
      </div>
    </div>
  );
}

export default BarcodeScannerModal;
