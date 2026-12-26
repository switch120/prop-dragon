"""Local operation checks with synthetic contacts and no real AWS or Mailtrap credentials."""
import io
import json
import os
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

import boto3
import configure
import report


class Operations(unittest.TestCase):
    @patch("configure.http.client.HTTPSConnection")
    def test_validate_dedicated_list(self, connect):
        client = connect.return_value
        response = client.getresponse.return_value
        response.status = 200
        response.read.return_value = b'{"id":42,"name":"Prop Dragon Weekly"}'
        token = "test-fixture-token"
        configure.validate_list(token, 42)
        connect.assert_called_once_with("mailtrap.io", timeout=10)
        client.request.assert_called_once_with("GET", "/api/contacts/lists/42",
                                               headers={"Authorization": "Bearer " + token})
        response.read.return_value = b'{"id":42,"name":"Another project"}'
        with self.assertRaisesRegex(RuntimeError, "Prop Dragon Weekly"):
            configure.validate_list(token, 42)
        response.status = 302
        with self.assertRaisesRegex(RuntimeError, "HTTP 302"):
            configure.validate_list(token, 42)
        self.assertEqual(client.close.call_count, 3)

    @patch("configure.guard")
    def test_parameters_are_private_and_do_not_overwrite_by_default(self, guard):
        ssm = guard.return_value.client.return_value
        ssm.put_parameter.return_value = {"Version": 1}
        with patch("sys.stdout", new_callable=io.StringIO) as output:
            configure.save("signature", "fake-secret", False)
            self.assertNotIn("fake-secret", output.getvalue())
        ssm.put_parameter.assert_called_once_with(Name="/prop-dragon/newsletter/signature",
            Tier="Standard", Type="SecureString", Value="fake-secret", Overwrite=False)

    @unittest.skipUnless(os.environ.get("PD_LOCAL_DYNAMO"), "requires local DynamoDB")
    def test_export_keeps_off_and_blocked_excludes_challenges(self):
        db = boto3.client("dynamodb", region_name="us-east-1", aws_access_key_id="local",
            aws_secret_access_key="local", endpoint_url="http://127.0.0.1:%d" %
            int(os.environ.get("PD_DYNAMO_PORT", 48181)))
        table = "report-" + str(uuid4())
        db.create_table(TableName=table, BillingMode="PAY_PER_REQUEST",
            KeySchema=[dict(AttributeName="id", KeyType="HASH")],
            AttributeDefinitions=[dict(AttributeName="id", AttributeType="S")])
        self.addCleanup(db.delete_table, TableName=table)
        stack = Mock()
        stack.describe_stacks.return_value = {"Stacks": [{
            "Outputs": [dict(OutputKey="Subscribers", OutputValue=table)],
            "Parameters": [dict(ParameterKey="Open", ParameterValue="yes"),
                           dict(ParameterKey="Sync", ParameterValue="no")]}]}
        session = Mock()
        session.client.side_effect = {"cloudformation": stack, "dynamodb": db}.__getitem__
        for state in ["active", "off", "blocked", "renewing"]:
            record = dict(id={"S": "sub#" + state}, state={"S": state},
                email={"S": state + "@example.test"}, notice={"S": "weekly-v1"},
                changedAt={"N": "1800000000000"}, consentSource={"S": "test"})
            if state == "blocked":
                record.update(queue={"S": "mailtrap"}, attempts={"N": "1"})
            db.put_item(TableName=table, Item=record)
        db.put_item(TableName=table, Item={"id": {"S": "confirm#pending"}})
        totals = report.snapshot(session)
        self.assertEqual(totals, dict(active=1, off=1, blocked=1, renewing=1, pending_sync=1, failed=1,
            five_issues=5, review_capacity=False, intake="yes", sync="no"))
        export = io.StringIO()
        self.assertEqual(report.snapshot(session, export), totals)
        rows = [json.loads(line) for line in export.getvalue().splitlines()]
        self.assertCountEqual([r["status"] for r in rows], ["active", "off", "blocked", "renewing"])
        self.assertTrue(all(r["changed"].endswith("+00:00") for r in rows))
