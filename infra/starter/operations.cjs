'use strict';
// Attach optional safeguards to the existing stack. No subscription is created.
// A blank topic leaves monitoring off, including the extra aggregate ledger read.
module.exports=function operations(template){
  const {Parameters,Resources}=template;
  Parameters.ProjectRecovery={Type:'String',Default:'no',AllowedValues:['no','yes']};
  Parameters.AlertTopicArn={Type:'String',Default:'',AllowedPattern:'^$|^arn:aws:sns:us-east-1:[0-9]{12}:[a-zA-Z0-9_-]{1,256}$'};
  const ref=Ref=>({Ref});
  const alerts='EnableAlerting',recovery='EnableProjectRecovery';
  template.Conditions={
    [recovery]:{'Fn::Equals':[ref('ProjectRecovery'),'yes']},
    [alerts]:{'Fn::Not':[{'Fn::Equals':[ref('AlertTopicArn'),'']}]}
  };
  const optional=value=>({'Fn::If':[recovery,value,ref('AWS::NoValue')]});
  Object.assign(Resources.ProjectFiles.Properties,{
    VersioningConfiguration:optional({Status:'Enabled'}),
    LifecycleConfiguration:optional({Rules:[
      {Id:'ExpireOldBlocks',Status:'Enabled',NoncurrentVersionExpiration:{NoncurrentDays:7}},
      {Id:'CleanEmptyMarkers',Status:'Enabled',ExpiredObjectDeleteMarker:true}
    ]})
  });
  Resources.Starter.Properties.Environment.Variables.OPERATIONS={'Fn::If':[alerts,'yes','no']};
  const add=(id,type,Properties)=>Resources[id]={Type:'AWS::'+type,Condition:alerts,Properties};
  const alarm=(id,Namespace,MetricName,Dimensions,Threshold,description,missing='notBreaching')=>
    add(id,'CloudWatch::Alarm',{Namespace,MetricName,...(Dimensions?{Dimensions}:{}),
      AlarmDescription:'Prop Dragon beta. '+description,ComparisonOperator:'GreaterThanOrEqualToThreshold',
      Statistic:'Sum',Period:300,EvaluationPeriods:1,Threshold,TreatMissingData:missing,
      AlarmActions:[ref('AlertTopicArn')]});
  const fn=[{Name:'FunctionName',Value:ref('Starter')}],api=[{Name:'ApiId',Value:ref('Api')}];
  alarm('StarterErrors','AWS/Lambda','Errors',fn,1,'Check Starter runtime errors.');
  alarm('StarterThrottles','AWS/Lambda','Throttles',fn,1,'Check Lambda concurrency.');
  alarm('StarterServerErrors','AWS/ApiGateway','5xx',api,1,'Check server responses and integration latency.');
  alarm('StarterClientErrors','AWS/ApiGateway','4xx',api,10,'Inspect client error burst, including possible gateway throttling.');
  const namespace={'Fn::Sub':'PropDragon/${AWS::StackName}'};
  for(const [metric,marker,threshold,message] of [
    ['SaveFailure','PDSaveFailed',1,'Check project saves, transfers and capacity.'],
    ['LowBalance','PDBalanceLow',1,'Hosted allowance is at or below $2 including holds.'],
    ['LedgerUnavailable','PDLedgerUnavailable',1,'Could not read the shared spending ledger.']
  ]){
    add(metric+'Filter','Logs::MetricFilter',{LogGroupName:ref('Logs'),FilterPattern:'"'+marker+'"',
      MetricTransformations:[{MetricNamespace:namespace,MetricName:metric,MetricValue:'1',DefaultValue:0}]});
    alarm(metric+'Alarm',namespace,metric,null,threshold,message);
  }
};
