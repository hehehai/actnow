import {
  getPrimaryLanguageLabel,
  PRIMARY_LANGUAGES,
  type PrimaryLanguageCode,
} from "@actnow/common";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { client, orpc } from "@/lib/orpc";
import { authQueryOptions } from "@/lib/queries";

export function LanguageTab() {
  const queryClient = useQueryClient();
  const { data: profile } = useQuery(orpc.app.user.getProfile.queryOptions());
  const updateLanguage = useMutation({
    mutationFn: (language: PrimaryLanguageCode) =>
      client.app.user.updatePrimaryLanguage({ language }),
    onSuccess: async ({ primaryLanguage }) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: orpc.app.user.getProfile.key(),
        }),
        queryClient.invalidateQueries({
          queryKey: authQueryOptions().queryKey,
        }),
      ]);
      toast.success(
        `Account language updated to ${getPrimaryLanguageLabel(primaryLanguage)}`
      );
    },
  });

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1.5">
        <Label
          className="font-medium text-sm"
          htmlFor="account-primary-language"
        >
          Preferred language
        </Label>
        <p className="text-muted-foreground text-sm">
          Saved to your Actnow account. The website will stay in English.
        </p>
      </div>
      <Select<PrimaryLanguageCode>
        disabled={!profile || updateLanguage.isPending}
        onValueChange={(value) => {
          if (value && value !== profile?.primaryLanguage)
            updateLanguage.mutate(value);
        }}
        value={profile?.primaryLanguage ?? null}
      >
        <SelectTrigger
          className="min-w-48 rounded-xl"
          id="account-primary-language"
        >
          <SelectValue>
            {updateLanguage.isPending
              ? "Saving…"
              : profile
                ? getPrimaryLanguageLabel(profile.primaryLanguage)
                : "—"}
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="end" className="min-w-48 rounded-xl p-1">
          {PRIMARY_LANGUAGES.map((lang) => (
            <SelectItem
              className="rounded-lg py-2 text-sm"
              key={lang.code}
              value={lang.code}
            >
              <span lang={lang.code}>{lang.label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
