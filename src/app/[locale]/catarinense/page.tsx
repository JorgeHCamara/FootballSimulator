import { statePage } from "../../../components/StatePage.tsx";

export const dynamic = "error";
export const revalidate = false;
export const dynamicParams = false;

const route = statePage("BRSC");
export const generateMetadata = route.generateMetadata;
export default route.Page;
