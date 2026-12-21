import { FeatureGuard } from "@/components/FeatureGuard";
import { NearMeScreen } from "@/components/amenities/NearMeScreen";

// Public page: canteens, messes, food outlets and cycle shops near the user.
export default function NearMePage() {
  return (
    <FeatureGuard feature="amenities">
      <NearMeScreen />
    </FeatureGuard>
  );
}
