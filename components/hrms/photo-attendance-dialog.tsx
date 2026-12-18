"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, MapPin, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface PhotoAttendanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: {
    _id: string;
    employeeId: string;
    fullName: string;
  } | null;
  attendanceDate: string;
  onSuccess: () => void;
}

export function PhotoAttendanceDialog({
  open,
  onOpenChange,
  employee,
  attendanceDate,
  onSuccess,
}: PhotoAttendanceDialogProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string>("");

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setCapturedImage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera access denied or unavailable: ${err.message}`
          : "Camera unavailable"
      );
    }
  };

  useEffect(() => {
    if (open) {
      startCamera();
    } else {
      stopCamera();
      setCapturedImage(null);
      setLocationStatus("");
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
    setCapturedImage(dataUrl);
    stopCamera();
  };

  const getCoordinatesAndAddress = async (): Promise<{
    lat: number | null;
    lng: number | null;
    address: string;
  }> => {
    if (!("geolocation" in navigator)) {
      return { lat: null, lng: null, address: "Geolocation unsupported" };
    }
    setLocationStatus("Fetching GPS location...");
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          timeout: 12000,
          enableHighAccuracy: true,
        });
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      let address = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      try {
        setLocationStatus("Resolving address...");
        const geoRes = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
        );
        if (geoRes.ok) {
          const geoData = await geoRes.json();
          if (geoData?.display_name) {
            address = String(geoData.display_name).slice(0, 180);
          }
        }
      } catch {
        // Fallback to raw coordinates
      }
      return { lat, lng, address };
    } catch {
      return { lat: null, lng: null, address: "GPS permission denied / unavailable" };
    }
  };

  const handleSubmit = async () => {
    if (!employee || !capturedImage) return;
    setSubmitting(true);
    try {
      const loc = await getCoordinatesAndAddress();
      const res = await fetch("/api/v1/hrms/attendance/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeProfileId: employee._id,
          attendanceDate,
          status: "PRESENT",
          withSelfie: true,
          profileImgUrl: capturedImage,
          startLat: loc.lat,
          startLong: loc.lng,
          locationAddress: loc.address,
          reason: "Selfie & GPS attendance check-in",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to mark attendance");
      toast.success(`Marked ${employee.fullName} present with selfie & GPS`);
      onOpenChange(false);
      onSuccess();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Attendance failed");
    } finally {
      setSubmitting(false);
      setLocationStatus("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-4 w-4" />
            Selfie & GPS Attendance
          </DialogTitle>
          <DialogDescription>
            {employee?.fullName} ({employee?.employeeId}) · {attendanceDate} (IST)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative rounded-xl border border-slate-200 bg-slate-950 overflow-hidden aspect-video flex items-center justify-center">
            {cameraError ? (
              <p className="text-xs text-rose-300 px-6 text-center">
                {cameraError}
              </p>
            ) : capturedImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={capturedImage}
                alt="Captured selfie"
                className="w-full h-full object-cover"
              />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            )}
          </div>

          {locationStatus && (
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 animate-pulse" />
              {locationStatus}
            </p>
          )}
        </div>

        <DialogFooter className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {!capturedImage ? (
            <Button
              type="button"
              disabled={!!cameraError}
              onClick={handleCapture}
              className="bg-slate-900 text-white"
            >
              <Camera className="h-3.5 w-3.5 mr-1.5" />
              Capture Selfie
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={startCamera}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Retake
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Submitting..." : "Submit Attendance"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
