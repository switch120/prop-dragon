'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
// Only the pinned identifiers, sizes and digests are needed in Lambda.
const field=require('../../shared/field.json');
const resourcesByDigest=field.filter(x=>x.kind==='sound'||x.kind==='texture').flatMap(x=>x.parts);
const wildlife=require('../../shared/wildlife.json').concat(field.filter(x=>x.kind==='model')).map(({id,version,bytes})=>({id,version,bytes}));
// Lambda exposes the service clients, but their transitive Smithy modules
// are not part of the runtime contract. Ship the pinned signer in this bundle.
const signer=require('esbuild').buildSync({entryPoints:[require.resolve('@smithy/signature-v4')],
  platform:'node',target:'node22',format:'iife',globalName:'Smithy',bundle:true,write:false,minify:true}).outputFiles[0].text;
const source=read('handler.cjs')
  .replace("require('../../shared/memberships.json')",()=>read('../../shared/memberships.json'))
  .replace("require('../../shared/field.json')",JSON.stringify(resourcesByDigest))
  .replace("require('../../shared/wildlife.json')",JSON.stringify(wildlife)).replace(/require\('(\.\.?\/[\w/.-]+\.cjs)'\)/g,(_,file)=>
  '(()=>{const module={exports:{}};'+read(file)+';return module.exports;})()')
  .replace("require('@smithy/signature-v4')",()=>'(()=>{'+signer+';return Smithy})()')+
  '\nconst dispatch=(()=>{const exports={handler:handle};'+read('../installation.cjs')+';return exports.protectedHandler;})();'+
  '\n';
const ref=Ref=>({Ref}),sub=value=>({'Fn::Sub':value}),att=(name,key='Arn')=>({'Fn::GetAtt':[name,key]});
const resources={};
function add(id,Type,Properties){resources[id]={Type:'AWS::'+Type,Properties};return ref(id);}
const origin='https://propdragon.aethercode.com';
const issuer=sub('https://cognito-idp.us-east-1.amazonaws.com/${Pool}');
const api=add('Api','ApiGatewayV2::Api',{ProtocolType:'HTTP',Name:'Prop Dragon starter',
  CorsConfiguration:{AllowOrigins:[origin,'https://propdragon.app'],AllowHeaders:['content-type','authorization'],AllowMethods:['POST'],MaxAge:600}});
const authorizer=add('Auth','ApiGatewayV2::Authorizer',{ApiId:api,Name:'WebStudio',AuthorizerType:'JWT',
  IdentitySource:['$request.header.Authorization'],JwtConfiguration:{Issuer:issuer,Audience:[ref('Client'),ref('DesktopClient')]}});
add('Logs','Logs::LogGroup',{LogGroupName:'/aws/lambda/prop-dragon-starter',RetentionInDays:7});
const table=name=>sub('arn:aws:dynamodb:us-east-1:${AWS::AccountId}:table/${'+name+'}');
require('./events.cjs')({add,ref,att,sub});
const privateFiles=add('ProjectFiles','S3::Bucket',{
  PublicAccessBlockConfiguration:{BlockPublicAcls:true,BlockPublicPolicy:true,IgnorePublicAcls:true,RestrictPublicBuckets:true},
  OwnershipControls:{Rules:[{ObjectOwnership:'BucketOwnerEnforced'}]},
  BucketEncryption:{ServerSideEncryptionConfiguration:[{ServerSideEncryptionByDefault:{SSEAlgorithm:'AES256'}}]}
});
Object.assign(resources.ProjectFiles,{DeletionPolicy:'Retain',UpdateReplacePolicy:'Retain'});
const role=add('Role','IAM::Role',{AssumeRolePolicyDocument:{Version:'2012-10-17',Statement:[
  {Effect:'Allow',Action:'sts:AssumeRole',Principal:{Service:'lambda.amazonaws.com'}}]},
  Policies:[{PolicyName:'Starter',PolicyDocument:{Version:'2012-10-17',Statement:[
    {Effect:'Allow',Action:['logs:CreateLogStream','logs:PutLogEvents'],Resource:att('Logs')},
    {Effect:'Allow',Action:['dynamodb:GetItem','dynamodb:ConditionCheckItem','dynamodb:UpdateItem'],Resource:table('Members')},
    {Effect:'Allow',Action:['dynamodb:GetItem','dynamodb:ConditionCheckItem','dynamodb:PutItem','dynamodb:Query','dynamodb:UpdateItem'],Resource:table('Catalog'),
      Condition:{'ForAllValues:StringLike':{'dynamodb:LeadingKeys':['HOSTED#*','STARTER#*']},Null:{'dynamodb:LeadingKeys':'false'}}},
    {Effect:'Allow',Action:'dynamodb:DeleteItem',Resource:table('Catalog'),
      Condition:{'ForAllValues:StringLike':{'dynamodb:LeadingKeys':['HOSTED#*']},Null:{'dynamodb:LeadingKeys':'false'}}},
    {Effect:'Allow',Action:'dynamodb:UpdateItem',Resource:table('ProofTable')},
    {Effect:'Allow',Action:'appsync:EventPublish',Resource:sub('arn:aws:appsync:us-east-1:${AWS::AccountId}:apis/${Live.ApiId}/channelNamespace/studio')},
    {Effect:'Allow',Action:['s3:GetObject','s3:PutObject','s3:DeleteObject'],Resource:sub('arn:aws:s3:::${ProjectFiles}/*')},
    {Effect:'Allow',Action:'s3:GetObject',Resource:sub('arn:aws:s3:::${CommunityBucket}/pilot/wildlife/v1/*')},
    {Effect:'Allow',Action:'lambda:InvokeFunction',Resource:sub('arn:aws:lambda:us-east-1:${AWS::AccountId}:function:prop-dragon-starter')},
    {Effect:'Allow',Action:'ssm:GetParameter',Resource:[
      ...['openai','meshy-encryption'].map(name=>sub('arn:aws:ssm:us-east-1:${AWS::AccountId}:parameter/prop-dragon/starter/'+name)),
      {'Fn::If':['TestBilling',sub('arn:aws:ssm:us-east-1:${AWS::AccountId}:parameter/prop-dragon/starter/stripe-test'),ref('AWS::NoValue')]}]}
  ]}}]});
const fn=add('Starter','Lambda::Function',{FunctionName:'prop-dragon-starter',Runtime:'nodejs22.x',Handler:'index.handler',Role:att('Role'),
  Timeout:require('./study-timeouts.cjs').workerSeconds,MemorySize:512,Architectures:['arm64'],Code:{ZipFile:require('esbuild').transformSync(source,{target:'node22',minify:true,charset:'ascii'}).code},
  Environment:{Variables:{SIGN_IN:ref('EmailLogin'),POOL:ref('Pool'),BILLING:ref('Billing'),EVENT_HOST:att('Live','Dns.Http'),PROJECT_BUCKET:privateFiles,WILDLIFE_BUCKET:ref('CommunityBucket'),ISSUER:issuer,DESKTOP_CLIENT:ref('DesktopClient'),DESKTOP_KEYS:ref('DesktopKeys'),PROOFS:ref('ProofTable'),OAUTH_CLIENT:ref('Client'),MEMBERS:ref('Members'),CATALOG:ref('Catalog'),ORIGIN:origin,ENABLED:ref('Enabled'),GENERATION:ref('GenerationEnabled'),COMMUNITY_MODE:ref('CommunityMode')}}});
const sweep=add('StudySweep','Events::Rule',{ScheduleExpression:'rate(1 minute)',State:'ENABLED',
  Targets:[{Id:'PollStudies',Arn:att('Starter'),Input:JSON.stringify({studioTick:true})}]});
add('SweepInvoke','Lambda::Permission',{FunctionName:fn,Principal:'events.amazonaws.com',Action:'lambda:InvokeFunction',SourceArn:att('StudySweep')});
add('Integration','ApiGatewayV2::Integration',{ApiId:api,IntegrationType:'AWS_PROXY',IntegrationUri:att('Starter'),PayloadFormatVersion:'2.0',TimeoutInMillis:29000});
add('Route','ApiGatewayV2::Route',{ApiId:api,RouteKey:'POST /starter',AuthorizationType:'JWT',AuthorizerId:authorizer,Target:sub('integrations/${Integration}')});
add('Invoke','Lambda::Permission',{FunctionName:fn,Principal:'apigateway.amazonaws.com',Action:'lambda:InvokeFunction',
  SourceAccount:ref('AWS::AccountId'),SourceArn:sub('arn:aws:execute-api:us-east-1:${AWS::AccountId}:${Api}/*/POST/starter')});
add('StripeTest','ApiGatewayV2::Route',{ApiId:api,RouteKey:'POST /stripe-test',Target:sub('integrations/${Integration}')});
add('StripeTestInvoke','Lambda::Permission',{FunctionName:fn,Action:'lambda:InvokeFunction',Principal:'apigateway.amazonaws.com',
  SourceAccount:ref('AWS::AccountId'),SourceArn:sub('arn:aws:execute-api:us-east-1:${AWS::AccountId}:${Api}/*/POST/stripe-test')});
add('MeshyReturn','ApiGatewayV2::Route',{ApiId:api,RouteKey:'POST /meshy-return',Target:sub('integrations/${Integration}')});
add('MeshyInvoke','Lambda::Permission',{FunctionName:fn,Principal:'apigateway.amazonaws.com',Action:'lambda:InvokeFunction',
  SourceAccount:ref('AWS::AccountId'),SourceArn:sub('arn:aws:execute-api:us-east-1:${AWS::AccountId}:${Api}/*/POST/meshy-return')});
add('DesktopRoute','ApiGatewayV2::Route',{ApiId:api,RouteKey:'POST /desktop',AuthorizationType:'JWT',AuthorizerId:authorizer,Target:sub('integrations/${Integration}')});
add('DesktopInvoke','Lambda::Permission',{FunctionName:fn,Principal:'apigateway.amazonaws.com',Action:'lambda:InvokeFunction',
  SourceAccount:ref('AWS::AccountId'),SourceArn:sub('arn:aws:execute-api:us-east-1:${AWS::AccountId}:${Api}/*/POST/desktop')});
add('Stage','ApiGatewayV2::Stage',{ApiId:api,StageName:'$default',AutoDeploy:true,DefaultRouteSettings:{ThrottlingBurstLimit:6,ThrottlingRateLimit:2}});
const template={AWSTemplateFormatVersion:'2010-09-09',Parameters:{DesktopClient:{Type:'String'},DesktopKeys:{Type:'String'},ProofTable:{Type:'String'},Pool:{Type:'String'},Client:{Type:'String'},Catalog:{Type:'String'},Members:{Type:'String'},
  CommunityBucket:{Type:'String',AllowedPattern:'prop-dragon-community-objects-[a-z0-9]+'},
  Billing:{Type:'String',AllowedValues:['off','test'],Default:'off'},
  GenerationEnabled:{Type:'String',AllowedValues:['no','yes'],Default:'yes'},
  CommunityMode:{Type:'String',AllowedValues:['starters','catalog','full'],Default:'starters'},
  Enabled:{Type:'String',AllowedValues:['no','yes'],Default:'no'}},Resources:resources,Outputs:{EventHost:{Value:att('Live','Dns.Http')},Endpoint:{Value:att('Api','ApiEndpoint')}}};
require('./operations.cjs')(template);
template.Conditions.TestBilling={'Fn::Equals':[ref('Billing'),'test']};
resources.StripeTest.Condition=resources.StripeTestInvoke.Condition='TestBilling';
template.Parameters.EmailLogin={Type:'String',AllowedValues:['no','yes'],Default:'no'};
template.Conditions.EmailEnabled={'Fn::Equals':[ref('EmailLogin'),'yes']};
add('TestSignup','ApiGatewayV2::Route',{ApiId:api,RouteKey:'POST /test-signup',AuthorizationType:'NONE',Target:sub('integrations/${Integration}')});
add('TestSignupInvoke','Lambda::Permission',{FunctionName:fn,Action:'lambda:InvokeFunction',Principal:'apigateway.amazonaws.com',
  SourceAccount:ref('AWS::AccountId'),SourceArn:sub('arn:aws:execute-api:us-east-1:${AWS::AccountId}:${Api}/*/POST/test-signup')});
resources.Stage.Properties.RouteSettings={'POST /test-signup':{ThrottlingBurstLimit:2,ThrottlingRateLimit:0.1}};
resources.Stage.DependsOn='TestSignup';
const poolArn=sub('arn:aws:cognito-idp:us-east-1:${AWS::AccountId}:userpool/${Pool}');
resources.Role.Properties.Policies[0].PolicyDocument.Statement.push({'Fn::If':['EmailEnabled',
  {Effect:'Allow',Action:'cognito-idp:AdminCreateUser',Resource:poolArn},ref('AWS::NoValue')]});
add('TokenRole','IAM::Role',{AssumeRolePolicyDocument:{Version:'2012-10-17',Statement:[
  {Effect:'Allow',Principal:{Service:'lambda.amazonaws.com'},Action:'sts:AssumeRole'}]},
  Policies:[{PolicyName:'ReadLink',PolicyDocument:{Version:'2012-10-17',Statement:[
    {Effect:'Allow',Action:'dynamodb:GetItem',Resource:table('Members')}]}}]});
add('Token','Lambda::Function',{Runtime:'nodejs22.x',Handler:'index.handler',Role:att('TokenRole'),Timeout:4,
  Code:{ZipFile:read('../identity/token.cjs')},Environment:{Variables:{MEMBERS:ref('Members'),POOL:ref('Pool'),
    WEB:ref('Client'),DESKTOP:ref('DesktopClient')}}});
add('TokenInvoke','Lambda::Permission',{FunctionName:ref('Token'),Action:'lambda:InvokeFunction',
  Principal:'cognito-idp.amazonaws.com',SourceArn:poolArn,SourceAccount:ref('AWS::AccountId')});
template.Outputs.TokenTrigger={Value:att('Token')};
if(require.main===module)console.log(JSON.stringify(template));
module.exports=template;
