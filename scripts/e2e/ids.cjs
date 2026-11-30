const {PrismaClient}=require(process.cwd()+"/node_modules/@prisma/client");const p=new PrismaClient();
(async()=>{
 const cs=await p.company.findMany({select:{id:true,code:true}});
 const sak=cs.find(c=>c.code==="sakura-tech").id;
 const fixed={employee:{user:{email:{notIn:["emp.sakura.001@demo.jp","emp.sakura.002@demo.jp","emp.sakura.003@demo.jp"]}}}};
 const noConsent=await p.response.findFirst({where:{companyId:sak,status:"SUBMITTED",consentToShare:false,interviewRequested:false,...fixed},select:{id:true}});
 const consent=await p.response.findFirst({where:{companyId:sak,status:"SUBMITTED",OR:[{consentToShare:true},{interviewRequested:true}],...fixed},select:{id:true}});
 console.log(JSON.stringify({companies:Object.fromEntries(cs.map(c=>[c.code,c.id])),noConsent:noConsent.id,consent:consent.id}));
 await p.$disconnect();})()
