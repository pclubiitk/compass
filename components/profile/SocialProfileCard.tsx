"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Search, Map, LogOut, Camera, Info, Trash2, UserSearch, Megaphone } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useGContext } from "@/components/ContextProvider";
import { ModeToggle } from "@/components/ui/mode-toggle";
import { useState, useEffect } from "react";

// TODO: Add tool tips

export function SocialProfileCard({
  email,
  userID,
  hasProfilePhoto,
  onProfileUpdate,
}: {
  email: string;
  userID?: string;
  hasProfilePhoto: boolean;
  onProfileUpdate?: () => void;
}) {
  const router = useRouter();
  const { setLoggedIn, setGlobalLoading } = useGContext();

  const BACKEND_URL = process.env.NEXT_PUBLIC_AUTH_URL;
  const searchUiUrl = process.env.NEXT_PUBLIC_SEARCH_DOMAIN || "";

  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [hasProfileImage, setHasProfileImage] = useState(hasProfilePhoto);
  const [timestamp, setTimestamp] = useState(Date.now());

  useEffect(() => {
    setHasProfileImage(hasProfilePhoto);
  }, [hasProfilePhoto]);

  // Background Image Logic Construction
  const imageUrls: string[] = [];

  if (preview) {
    imageUrls.push(`url("${preview}")`);
  }

  //for showing temporary preview when user selects a new image
  useEffect(() => {
    if (!selectedImage) return;
    const url = URL.createObjectURL(selectedImage);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedImage]);

  // Reset preview when the profile picture is updated from the server i.e. the uploading is done
  useEffect(() => {
    if (!uploading) {
      setPreview(null);
      setSelectedImage(null);
    }
  }, [uploading]);

  // Uploading a new image
  const handleUpload = async (file: File) => {
    const formData = new FormData();
    formData.append("profileImage", file);

    try {
      setUploading(true);

      const res = await fetch(`${BACKEND_URL}/api/profile/pfp`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const data = await res.json();

      if (res.ok) {
        toast.success("Profile image updated!");
        setHasProfileImage(true);
        setTimestamp(Date.now());
        onProfileUpdate?.();
      } else {
        toast.error(data.error || "Upload failed");
      }
    } catch {
      toast.error("Error uploading image");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    try {
      setDeleting(true);
      const res = await fetch(`${BACKEND_URL}/api/profile/pfp`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Failed to remove profile image");
        return;
      }

      setHasProfileImage(false);
      setPreview(null);
      setSelectedImage(null);
      setTimestamp(Date.now());
      setDeleteDialogOpen(false);
      toast.success("Profile image removed.");
      onProfileUpdate?.();
    } catch {
      toast.error("Failed to remove profile image");
    } finally {
      setDeleting(false);
    }
  };

  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      toast("File size must be less than 10 MB.");
      return;
    }
    setSelectedImage(file);
    handleUpload(file);
  };

  const logOut = async () => {
    try {
      setGlobalLoading(true);
      const res = await fetch(`${BACKEND_URL}/api/auth/logout`, {
        method: "GET",
        credentials: "include",
      });

      const data = await res.json();

      if (res.ok) {
        // Clear all sessionStorage on logout
        if (typeof window !== "undefined") {
          sessionStorage.clear();
        }
        
        toast(data.message);
        setLoggedIn(false);
        router.replace("/login");
      }
    } catch {
      toast("Something went wrong, Try again later.");
    } finally {
      setGlobalLoading(false);
    }
  };

  return (
    <Card className="overflow-hidden pt-0">
      <div className="h-32 md:h-40 bg-linear-to-r from-blue-100 to-teal-100 dark:from-slate-800 dark:to-slate-900" />
      <div className="flex flex-col items-center -mt-24 sm:-mt-30 p-6 relative">
        <div className="relative group w-32 h-32 sm:w-36 sm:h-36">
          <Avatar
            key={timestamp}
            className="w-full h-full border-4 border-card shadow-2xl transition-transform duration-300 ring-4 ring-purple-500/20 dark:ring-purple-400/30"
          >
            {/* updating timestamp makes the asset reload once uploaded */}
            <AvatarImage
              src={
                preview
                  ? preview
                  : hasProfileImage
                    ? `${process.env.NEXT_PUBLIC_ASSET_URL}/pfp/${userID}.webp?t=${timestamp}`
                    : undefined
              }
              className="object-cover"
            />
            <AvatarFallback>
              {email ? email.slice(0, 2).toUpperCase() : "NA"}
            </AvatarFallback>
          </Avatar>

          {hasProfileImage && (
            <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
              <DialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove profile image"
                  className="absolute inset-0 h-full w-full rounded-full !bg-slate-500/70 !text-red-600 opacity-0 backdrop-brightness-75 backdrop-grayscale transition-opacity duration-200 group-hover:opacity-100 hover:!bg-slate-500/75"
                >
                  <Trash2 className="h-8 w-8" />
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Remove profile image?</DialogTitle>
                  <DialogDescription>
                    Your profile will use its default avatar until you upload a new image.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button type="button" variant="outline" disabled={deleting}>
                      Cancel
                    </Button>
                  </DialogClose>
                  <Button type="button" variant="destructive" onClick={handleDelete} disabled={deleting}>
                    {deleting ? "Removing..." : "Remove image"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}

          {/* Camera icon at the bottom of the avatar */}
          <label
            htmlFor="profile-upload"
            className="absolute bottom-0 left-1/2 translate-x-1/2 bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white rounded-full p-2.5 cursor-pointer shadow-lg transition-all hover:scale-110 ring-4 ring-card z-10"
          >
            <Camera className="h-4 w-4" />
            <input
              id="profile-upload"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
              disabled={uploading}
            />
          </label>
        </div>

        {/* Email with better styling */}
        <p className="text-muted-foreground mt-4 text-sm font-medium">
          {email}
        </p>

        {/* Action buttons with better spacing and styling */}
        <div className="flex flex-wrap gap-3 mt-6 justify-center">
          <Button
            variant="outline"
            size="icon"
            className="h-12 w-12 shadow-md hover:shadow-lg transition-all hover:scale-105"
            onClick={() => {
              window.location.href = searchUiUrl;
            }}
          >
            <UserSearch className="h-5 w-5" />
          </Button>

          {/* Map button with "Under Development" badge */}
          <div className="relative">
            <Button
              variant="outline"
              size="icon"
              className="h-12 w-12 shadow-md hover:shadow-lg transition-all hover:scale-105"
              onClick={() => router.push("/maps")}
            >
              <Map className="h-5 w-5" />
            </Button>
          </div>

          {/* Map button with "Under Development" badge */}
          <div className="relative">
            <Button
              variant="outline"
              size="icon"
              className="h-12 w-12 shadow-md hover:shadow-lg transition-all hover:scale-105"
              onClick={() => router.push("/noticeboard")}
            >
              <Megaphone className="h-5 w-5" />
            </Button>
          </div>

          {/* ModeToggle with "Under Development" badge */}
          <div className="relative">
            <div className="h-12 w-12 shadow-md hover:shadow-lg transition-all hover:scale-105">
              <ModeToggle />
            </div>
          </div>

          <Button
            variant="outline"
            size="icon"
            className="h-12 w-12"
            onClick={() => {
              window.location.href = `${searchUiUrl}/info`;
            }}
          >
            <Info />
          </Button>

          <Button
            variant="outline"
            size="icon"
            className="h-12 w-12 shadow-md hover:shadow-lg transition-all hover:scale-105 hover:bg-red-50 dark:hover:bg-red-950/20"
            onClick={logOut}
          >
            <LogOut className="h-5 w-5" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
