"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import { ThemeProvider as NextThemesProvider } from "next-themes"
import { useGContext } from "@/components/ContextProvider"

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  const { isPuppyLove } = useGContext()
  const pathname = usePathname()
  // PuppyLove is light-only. Forcing keeps the user's saved theme untouched.
  const forcedTheme = isPuppyLove && pathname.startsWith("/students") ? "light" : undefined
  return <NextThemesProvider {...props} forcedTheme={forcedTheme}>{children}</NextThemesProvider>
}
