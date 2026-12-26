'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
function template(){
 const R={},Outputs={},Parameters={};
 const ref=Ref=>({Ref}),get=(id,att='Arn')=>({'Fn::GetAtt':[id,att]}),sub=value=>({'Fn::Sub':value});
 const res=(id,Type,Properties,retain=false)=>{R[id]={Type,Properties,...retain?{DeletionPolicy:'Retain',UpdateReplacePolicy:'Retain'}:{}};return ref(id);};
 // ORIGIN remains the registered Google Drive return site.
 const host='propdragon.aethercode.com',origin='https://'+host;
 const origins=[origin,'https://propdragon.app'];
 const returns=origins.flatMap(site=>[site+'/',site+'/studio']);
 for(const name of ['UserPoolId','ClientId','ProofTable','MembersTable','DesktopKeys','Owner','Certificate'])
   Parameters[name]={Type:'String',NoEcho:name==='Owner'};
 Parameters.SignIn={Type:'String',AllowedValues:['google','email','apple'],Default:'google'};
 const Conditions={EmailLogin:{'Fn::Not':[{'Fn::Equals':[ref('SignIn'),'google']}]},
   AppleLogin:{'Fn::Equals':[ref('SignIn'),'apple']}};
 const optional=(condition,value)=>({'Fn::If':[condition,value,ref('AWS::NoValue')]});
 const client=res('Browser','AWS::Cognito::UserPoolClient',{
   ClientName:'Prop Dragon personal web pilot',UserPoolId:ref('UserPoolId'),GenerateSecret:false,AllowedOAuthFlowsUserPoolClient:true,
   AllowedOAuthFlows:['code'],AllowedOAuthScopes:['openid','email','profile'],SupportedIdentityProviders:['Google',optional('EmailLogin','COGNITO'),optional('AppleLogin','SignInWithApple')],
   ExplicitAuthFlows:['ALLOW_REFRESH_TOKEN_AUTH',optional('EmailLogin','ALLOW_USER_AUTH')],PreventUserExistenceErrors:'ENABLED',EnableTokenRevocation:true,
   CallbackURLs:returns,LogoutURLs:returns,IdTokenValidity:60,AccessTokenValidity:60,RefreshTokenValidity:1,
   TokenValidityUnits:{IdToken:'minutes',AccessToken:'minutes',RefreshToken:'days'},ReadAttributes:['email','email_verified']});
 const bucket=id=>res(id,'AWS::S3::Bucket',{
   BucketEncryption:{ServerSideEncryptionConfiguration:[{ServerSideEncryptionByDefault:{SSEAlgorithm:'AES256'}}]},
   OwnershipControls:{Rules:[{ObjectOwnership:'BucketOwnerEnforced'}]},
   PublicAccessBlockConfiguration:{BlockPublicAcls:true,BlockPublicPolicy:true,IgnorePublicAcls:true,RestrictPublicBuckets:true}
 },true);
 const site=bucket('Site'),files=bucket('Models');
 const oac=res('OriginAccess','AWS::CloudFront::OriginAccessControl',{OriginAccessControlConfig:{
   Name:'prop-dragon-pilot-site',OriginAccessControlOriginType:'s3',SigningBehavior:'always',SigningProtocol:'sigv4'}});
 const headers=res('Headers','AWS::CloudFront::ResponseHeadersPolicy',{ResponseHeadersPolicyConfig:{
   Name:'prop-dragon-pilot-security',SecurityHeadersConfig:{ContentTypeOptions:{Override:true},FrameOptions:{FrameOption:'DENY',Override:true},
   ReferrerPolicy:{ReferrerPolicy:'no-referrer',Override:true},StrictTransportSecurity:{AccessControlMaxAgeSec:31536000,Override:true}},
   CustomHeadersConfig:{Items:[{Header:'X-Permitted-Cross-Domain-Policies',Value:'none',Override:true}]}}});
 const edge=res('Edge','AWS::CloudFront::Distribution',{DistributionConfig:{
   Enabled:true,Aliases:[host,'propdragon.app','www.propdragon.app'],DefaultRootObject:'index.html',PriceClass:'PriceClass_100',HttpVersion:'http2',IPV6Enabled:true,
   ViewerCertificate:{AcmCertificateArn:ref('Certificate'),SslSupportMethod:'sni-only',MinimumProtocolVersion:'TLSv1.2_2021'},
   Origins:[{Id:'site',DomainName:get('Site','RegionalDomainName'),OriginAccessControlId:oac,S3OriginConfig:{OriginAccessIdentity:''}}],
   DefaultCacheBehavior:{TargetOriginId:'site',ViewerProtocolPolicy:'redirect-to-https',Compress:true,AllowedMethods:['GET','HEAD'],
    CachePolicyId:'658327ea-f89d-4fab-a63d-7e88639e58f6',ResponseHeadersPolicyId:headers}}});
 for(const b of ['Site','Models']){
   const statement=[{Effect:'Deny',Principal:'*',Action:'s3:*',Resource:[get(b),sub(''+ '${'+b+'.Arn}/*')],Condition:{Bool:{'aws:SecureTransport':'false'}}}];
   if(b==='Site')statement.push({Effect:'Allow',Principal:{Service:'cloudfront.amazonaws.com'},Action:'s3:GetObject',Resource:sub('${Site.Arn}/*'),
     Condition:{StringEquals:{'AWS:SourceArn':sub('arn:aws:cloudfront::${AWS::AccountId}:distribution/${Edge}')}}});
   res(b+'Policy','AWS::S3::BucketPolicy',{Bucket:ref(b),PolicyDocument:{Version:'2012-10-17',Statement:statement}});
 }
 const table=res('State','AWS::DynamoDB::Table',{BillingMode:'PAY_PER_REQUEST',OnDemandThroughput:{MaxReadRequestUnits:30,MaxWriteRequestUnits:40},
  AttributeDefinitions:[{AttributeName:'id',AttributeType:'S'}],KeySchema:[{AttributeName:'id',KeyType:'HASH'}],TimeToLiveSpecification:{AttributeName:'ttl',Enabled:true}},true);
 const api=res('Api','AWS::ApiGatewayV2::Api',{ProtocolType:'HTTP',Name:'prop-dragon-pilot',
   CorsConfiguration:{AllowOrigins:origins,AllowHeaders:['authorization','content-type'],AllowMethods:['POST'],MaxAge:600}});
 const issuer=sub('https://cognito-idp.us-east-1.amazonaws.com/${UserPoolId}');
 const auth=res('Authorizer','AWS::ApiGatewayV2::Authorizer',{Name:'Cognito',ApiId:api,AuthorizerType:'JWT',IdentitySource:['$request.header.Authorization'],
    JwtConfiguration:{Issuer:issuer,Audience:[ref('ClientId'),client]}});
 const allow=(Action,Resource)=>({Effect:'Allow',Action,Resource});
 const logs=res('Logs','AWS::Logs::LogGroup',{LogGroupName:'/aws/lambda/prop-dragon-pilot',RetentionInDays:7});
 const ddb=t=>sub('arn:aws:dynamodb:us-east-1:${AWS::AccountId}:table/${'+t+'}');
 res('Role','AWS::IAM::Role',{AssumeRolePolicyDocument:{Version:'2012-10-17',Statement:[{Effect:'Allow',Principal:{Service:'lambda.amazonaws.com'},Action:'sts:AssumeRole'}]},
   Policies:[{PolicyName:'private-pilot',PolicyDocument:{Version:'2012-10-17',Statement:[
     allow(['logs:CreateLogStream','logs:PutLogEvents'],get('Logs')),allow(['dynamodb:GetItem','dynamodb:PutItem','dynamodb:DeleteItem','dynamodb:UpdateItem'],get('State')),
     allow('dynamodb:UpdateItem',ddb('ProofTable')),allow('dynamodb:GetItem',ddb('MembersTable')),
     allow(['s3:GetObject','s3:PutObject','s3:DeleteObject'],sub('${Models.Arn}/private/*')),
     allow('ssm:GetParameter',sub('arn:aws:ssm:us-east-1:${AWS::AccountId}:parameter/prop-dragon/pilot/drive'))]}}]});
 const formats=read('../../shared/assets.mjs').replace('export function assetFormats','function assetFormats');
 const code=read('handler.cjs').replace("require('../community/identity.cjs')",()=> '(()=>{const module={};'+read('../community/identity.cjs')+';return module.exports})()').replace("require('../../shared/assets.mjs')",()=> '(()=>{'+formats+';return {assetFormats}})()').replace("require('../community/folders.cjs')",()=> '(()=>{const module={};'+read('../community/folders.cjs')+';return module.exports})()')
   +'\n'+read('../installation.cjs');
 res('Backend','AWS::Lambda::Function',{FunctionName:'prop-dragon-pilot',Role:get('Role'),Handler:'index.entry',Runtime:'nodejs22.x',
   Architectures:['arm64'],MemorySize:512,Timeout:24,Code:{ZipFile:code},Environment:{Variables:{
     MODELS:files,STATE:table,MEMBERS:ref('MembersTable'),OWNER:ref('Owner'),ISSUER:issuer,WEB:client,DESKTOP:ref('ClientId'),
     DESKTOP_KEYS:ref('DesktopKeys'),PROOFS:ref('ProofTable'),ORIGIN:origin}}});
 const integration=res('Integration','AWS::ApiGatewayV2::Integration',{ApiId:api,IntegrationType:'AWS_PROXY',IntegrationUri:get('Backend'),PayloadFormatVersion:'2.0',TimeoutInMillis:26000});
 for(const name of ['sync','callback']){
   res(name+'Route','AWS::ApiGatewayV2::Route',{ApiId:api,RouteKey:'POST /'+name,Target:sub('integrations/${Integration}'),
     ...name==='sync'?{AuthorizationType:'JWT',AuthorizerId:auth}:{AuthorizationType:'NONE'}});
   res(name+'Invoke','AWS::Lambda::Permission',{FunctionName:ref('Backend'),Principal:'apigateway.amazonaws.com',Action:'lambda:InvokeFunction',
     SourceAccount:ref('AWS::AccountId'),SourceArn:sub('arn:aws:execute-api:us-east-1:${AWS::AccountId}:${Api}/*/POST/'+name)});
 }
 res('Stage','AWS::ApiGatewayV2::Stage',{ApiId:api,StageName:'$default',AutoDeploy:true,DefaultRouteSettings:{ThrottlingBurstLimit:8,ThrottlingRateLimit:4}});
 for(const [name,Value] of Object.entries({WebClient:client,ApiUrl:get('Api','ApiEndpoint'),Site:site,CloudFront:get('Edge','DomainName'),Distribution:edge}))Outputs[name]={Value};
 return {AWSTemplateFormatVersion:'2010-09-09',Parameters,Conditions,Resources:R,Outputs};
}
if(require.main===module)console.log(JSON.stringify(template()));
module.exports=template;
