import {redirect} from "next/navigation";

export default async function VeterinaryPage({searchParams}:{searchParams:Promise<{visit?:string}>}){
  redirect((await searchParams).visit==="local"?"/veterinary/in-person":"/veterinary/online");
}
