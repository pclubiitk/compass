import { motion } from "framer-motion";
import type { CSSProperties, ReactNode } from "react";
export default function FadeAnim(props: { style?: CSSProperties; myname?: string; in?: boolean; children?: ReactNode }) {
  return <motion.div style={props.style} className={props.myname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>{props.children}</motion.div>;
}
