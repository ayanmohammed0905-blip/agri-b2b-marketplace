"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Camera, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { PriceReference } from "@/components/listings/PriceReference";
import { PriceForecastCard } from "@/components/listings/PriceForecastCard";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useAuth } from "@/lib/auth/AuthProvider";
import { createListing, updateListing, uploadCropPhoto } from "@/lib/services/listings";
import { en, type Dictionary } from "@/lib/i18n/en";

function isDictionaryKey(key: string): key is keyof Dictionary {
    return key in en;
}

const listingSchema = z.object({
    crop: z.string().trim().min(1, { message: "errCrop" }),
    variety: z.string().optional(),
    quantity: z.number({ message: "errQuantity" }).gt(0, { message: "errQuantity" }),
    unit: z.enum(["kg", "quintal", "ton"]),
    askingPrice: z.number({ message: "errPrice" }).gt(0, { message: "errPrice" }),
    grade: z.enum(["A", "B", "C"]),
    harvestDate: z.string().min(1, { message: "errDate" }),
    location: z.string().min(1),
});

export type ListingFormData = z.infer<typeof listingSchema>;

export interface ListingFormProps {
    listingId?: string;
    defaultValues?: Partial<ListingFormData & { photos: string[] }>;
}

interface PhotoItem {
    id: string;
    previewUrl: string;
    uploadedUrl?: string;
    uploading: boolean;
    error?: string;
}

function toPhotoItems(urls?: string[]): PhotoItem[] {
    if (!urls || urls.length === 0) return [];
    return urls.map((url, idx) => ({
        id: `initial-${idx}-${url}`,
        previewUrl: url,
        uploadedUrl: url,
        uploading: false,
    }));
}

export function ListingForm({ listingId, defaultValues }: ListingFormProps) {
    const { t } = useLanguage();
    const { user } = useAuth();
    const router = useRouter();

    const [photos, setPhotos] = useState<PhotoItem[]>(() =>
        toPhotoItems(defaultValues?.photos)
    );
    const blobUrlsRef = useRef<Set<string>>(new Set());

    const today = new Date().toISOString().split("T")[0];

    const {
        register,
        handleSubmit,
        setValue,
        watch,
        reset,
        formState: { errors, isSubmitting },
    } = useForm<ListingFormData>({
        resolver: zodResolver(listingSchema),
        defaultValues: {
            crop: defaultValues?.crop ?? "",
            variety: defaultValues?.variety ?? "",
            quantity: defaultValues?.quantity,
            unit: defaultValues?.unit ?? "kg",
            askingPrice: defaultValues?.askingPrice,
            grade: defaultValues?.grade ?? "A",
            harvestDate: defaultValues?.harvestDate ?? today,
            location: defaultValues?.location ?? user?.location ?? "",
        },
    });

    useEffect(() => {
        if (defaultValues) {
            reset({
                crop: defaultValues.crop ?? "",
                variety: defaultValues.variety ?? "",
                quantity: defaultValues.quantity,
                unit: defaultValues.unit ?? "kg",
                askingPrice: defaultValues.askingPrice,
                grade: defaultValues.grade ?? "A",
                harvestDate: defaultValues.harvestDate ?? today,
                location: defaultValues.location ?? user?.location ?? "",
            });
            if (defaultValues.photos) {
                setPhotos(toPhotoItems(defaultValues.photos));
            }
        }
    }, [defaultValues, reset, today, user]);

    useEffect(() => {
        const trackedBlobs = blobUrlsRef.current;
        return () => {
            trackedBlobs.forEach((url) => {
                URL.revokeObjectURL(url);
            });
            trackedBlobs.clear();
        };
    }, []);

    const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        const remainingSlots = 4 - photos.length;
        if (remainingSlots <= 0) return;

        const selectedFiles = Array.from(files).slice(0, remainingSlots);
        const newItems: Array<{ file: File; item: PhotoItem }> = selectedFiles.map(
            (file, idx) => {
                const previewUrl = URL.createObjectURL(file);
                blobUrlsRef.current.add(previewUrl);
                return {
                    file,
                    item: {
                        id: `upload-${Date.now()}-${idx}-${file.name}`,
                        previewUrl,
                        uploading: true,
                    },
                };
            }
        );

        setPhotos((prev) => [...prev, ...newItems.map((entry) => entry.item)]);
        e.target.value = "";

        newItems.forEach(({ file, item }) => {
            void uploadCropPhoto(file)
                .then((publicUrl) => {
                    setPhotos((prev) =>
                        prev.map((current) =>
                            current.id === item.id
                                ? {
                                      ...current,
                                      uploadedUrl: publicUrl,
                                      uploading: false,
                                      error: undefined,
                                  }
                                : current
                        )
                    );
                })
                .catch((err: unknown) => {
                    const message = err instanceof Error ? err.message : String(err);
                    const displayMessage = isDictionaryKey(message) ? t(message) : message;
                    toast.error(displayMessage);
                    setPhotos((prev) =>
                        prev.map((current) =>
                            current.id === item.id
                                ? {
                                      ...current,
                                      uploading: false,
                                      error: displayMessage,
                                  }
                                : current
                        )
                    );
                });
        });
    };

    const removePhoto = (index: number) => {
        setPhotos((prev) => {
            const itemToRemove = prev[index];
            if (itemToRemove && itemToRemove.previewUrl.startsWith("blob:")) {
                URL.revokeObjectURL(itemToRemove.previewUrl);
                blobUrlsRef.current.delete(itemToRemove.previewUrl);
            }
            return prev.filter((_, i) => i !== index);
        });
    };

    const isUploadingPhotos = photos.some((p) => p.uploading);
    const currentGrade = watch("grade");
    const currentUnit = watch("unit");
    const watchedCrop = watch("crop");
    const watchedPrice = watch("askingPrice");

    const onSubmit = async (data: ListingFormData) => {
        if (!user || isUploadingPhotos) return;

        const savedPhotos = photos
            .filter((p) => !p.uploading && !p.error)
            .map((p) => p.uploadedUrl ?? p.previewUrl);

        try {
            if (listingId) {
                await updateListing(listingId, {
                    crop: data.crop.trim(),
                    variety: data.variety?.trim() || undefined,
                    quantity: Number(data.quantity),
                    unit: data.unit,
                    askingPrice: Number(data.askingPrice),
                    grade: data.grade,
                    harvestDate: data.harvestDate,
                    location: data.location.trim(),
                    photos: savedPhotos,
                });
            } else {
                await createListing({
                    farmerId: user.id,
                    crop: data.crop.trim(),
                    variety: data.variety?.trim() || undefined,
                    quantity: Number(data.quantity),
                    unit: data.unit,
                    askingPrice: Number(data.askingPrice),
                    grade: data.grade,
                    harvestDate: data.harvestDate,
                    location: data.location.trim(),
                    photos: savedPhotos,
                });
            }

            toast.success(t("listingPublished"));
            router.push("/farmer/dashboard");
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            toast.error(isDictionaryKey(message) ? t(message) : message);
        }
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
            {/* Crop name */}
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="crop" className="text-base font-medium">
                    {t("cropName")}
                </Label>
                <Input
                    id="crop"
                    className="min-h-12 text-base"
                    {...register("crop")}
                />
                {errors.crop?.message && (
                    <p className="text-sm font-medium text-destructive">
                        {t(errors.crop.message as keyof Dictionary)}
                    </p>
                )}
            </div>

            {/* Variety */}
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="variety" className="text-base font-medium">
                    {t("variety")}
                </Label>
                <Input
                    id="variety"
                    className="min-h-12 text-base"
                    {...register("variety")}
                />
            </div>

            {/* Quantity and Unit */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="quantity" className="text-base font-medium">
                        {t("quantity")}
                    </Label>
                    <Input
                        id="quantity"
                        type="number"
                        step="any"
                        className="min-h-12 text-base"
                        {...register("quantity", { valueAsNumber: true })}
                    />
                    {errors.quantity?.message && (
                        <p className="text-sm font-medium text-destructive">
                            {t(errors.quantity.message as keyof Dictionary)}
                        </p>
                    )}
                </div>

                <div className="flex flex-col gap-1.5">
                    <Label className="text-base font-medium">{t("unit")}</Label>
                    <Select
                        value={currentUnit}
                        onValueChange={(val: "kg" | "quintal" | "ton") =>
                            setValue("unit", val, { shouldValidate: true })
                        }
                    >
                        <SelectTrigger className="min-h-12 w-full text-base">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="kg">kg</SelectItem>
                            <SelectItem value="quintal">quintal</SelectItem>
                            <SelectItem value="ton">ton</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>

            {/* Asking price */}
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="askingPrice" className="text-base font-medium">
                    {t("askingPrice")}
                </Label>
                <Input
                    id="askingPrice"
                    type="number"
                    step="any"
                    className="min-h-12 text-base"
                    {...register("askingPrice", { valueAsNumber: true })}
                />
                {errors.askingPrice?.message && (
                    <p className="text-sm font-medium text-destructive">
                        {t(errors.askingPrice.message as keyof Dictionary)}
                    </p>
                )}
                <PriceReference
                    crop={watchedCrop || ""}
                    askingPrice={Number(watchedPrice) || 0}
                />
                <PriceForecastCard crop={watchedCrop || ""} />
            </div>

            {/* Quality Grade */}
            <div className="flex flex-col gap-2">
                <Label className="text-base font-medium">{t("grade")}</Label>
                <div className="grid grid-cols-3 gap-3">
                    {(["A", "B", "C"] as const).map((gradeOption) => (
                        <Button
                            key={gradeOption}
                            type="button"
                            variant={currentGrade === gradeOption ? "default" : "outline"}
                            className="min-h-12 text-base font-semibold"
                            onClick={() => setValue("grade", gradeOption, { shouldValidate: true })}
                        >
                            {gradeOption}
                        </Button>
                    ))}
                </div>
            </div>

            {/* Harvest Date */}
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="harvestDate" className="text-base font-medium">
                    {t("harvestDate")}
                </Label>
                <Input
                    id="harvestDate"
                    type="date"
                    className="min-h-12 text-base"
                    {...register("harvestDate")}
                />
                {errors.harvestDate?.message && (
                    <p className="text-sm font-medium text-destructive">
                        {t(errors.harvestDate.message as keyof Dictionary)}
                    </p>
                )}
            </div>

            {/* Location */}
            <div className="flex flex-col gap-1.5">
                <Label htmlFor="location" className="text-base font-medium">
                    {t("location")}
                </Label>
                <Input
                    id="location"
                    className="min-h-12 text-base"
                    {...register("location")}
                />
            </div>

            {/* Photos */}
            <div className="flex flex-col gap-2">
                <Label className="text-base font-medium">{t("photos")}</Label>
                {photos.length < 4 && (
                    <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted/30 px-4 py-3 text-base font-medium text-muted-foreground transition-colors hover:bg-muted/50">
                        <Camera className="size-5" />
                        <span>{t("addPhotos")}</span>
                        <input
                            type="file"
                            multiple
                            accept="image/*"
                            className="hidden"
                            onChange={handlePhotoChange}
                        />
                    </label>
                )}
                {photos.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {photos.map((photo, index) => (
                            <div
                                key={photo.id}
                                className="relative aspect-square overflow-hidden rounded-lg border border-border"
                            >
                                <img
                                    src={photo.previewUrl}
                                    alt=""
                                    className="h-full w-full object-cover"
                                />
                                {photo.uploading && (
                                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/50 text-xs font-medium text-white">
                                        <Loader2 className="size-5 animate-spin" />
                                        <span>{t("uploadingPhoto")}</span>
                                    </div>
                                )}
                                {photo.error && !photo.uploading && (
                                    <div className="absolute inset-x-0 bottom-0 bg-destructive/90 px-1.5 py-1 text-center text-xs font-medium text-destructive-foreground">
                                        {t("photoUploadFailed")}
                                    </div>
                                )}
                                <button
                                    type="button"
                                    aria-label={t("removePhoto")}
                                    onClick={() => removePhoto(index)}
                                    className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black"
                                >
                                    <X className="size-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Actions: Cancel & Submit */}
            <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button
                    type="button"
                    variant="outline"
                    className="min-h-12 text-base font-medium"
                    onClick={() => router.push("/farmer/dashboard")}
                >
                    {t("cancel")}
                </Button>
                <Button
                    type="submit"
                    disabled={isSubmitting || isUploadingPhotos}
                    className="min-h-12 text-base font-semibold"
                >
                    {isUploadingPhotos ? t("uploadingPhoto") : t("publishListing")}
                </Button>
            </div>
        </form>
    );
}
