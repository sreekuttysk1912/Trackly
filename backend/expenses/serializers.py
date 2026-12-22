
from decimal import Decimal, ROUND_HALF_UP

from rest_framework import serializers
from .models import Expense, Group, GroupMember, GroupInvitation


class GroupMemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroupMember
        fields = "__all__"


class GroupSerializer(serializers.ModelSerializer):
    members = GroupMemberSerializer(many=True, read_only=True)
    spent = serializers.SerializerMethodField()
    expense_count = serializers.SerializerMethodField()

    class Meta:
        model = Group
        fields = [
            "id",
            "name",
            "description",
            "code",
            "budget",
            "created_at",
            "members",
            "spent",
            "expense_count",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "spent",
            "expense_count",
        ]

    def get_spent(self, obj):
        # Group budget counts the FULL expense amount.
        return sum(
            (expense.amount for expense in obj.expenses.all()),
            Decimal("0.00"),
        )

    def get_expense_count(self, obj):
        return obj.expenses.count()


class ExpenseSerializer(serializers.ModelSerializer):
    user_share = serializers.SerializerMethodField()

    class Meta:
        model = Expense
        fields = [
            "id",
            "title",
            "paid_by",
            "amount",
            "category",
            "description",
            "date",
            "user_id",
            "split_between",
            "group",
            "created_at",
            "user_share",
        ]
        read_only_fields = ["id", "created_at", "user_share"]

    def get_user_share(self, obj):
        # Personal expenses belong entirely to their owner.
        if not obj.group_id:
            return str(obj.amount)

        request = self.context.get("request")
        if request is None:
            return "0.00"

        current_user_id = str(
            request.query_params.get("user_id", "")
        ).strip()

        if not current_user_id:
            return "0.00"

        # Find the current user's membership in this group.
        member = obj.group.members.filter(
            user_id=current_user_id
        ).first()

        if member is None:
            return "0.00"

        # split_between contains the selected GroupMember IDs.
        selected_members = obj.split_between or []
        selected_ids = {str(member_id) for member_id in selected_members}

        if str(member.id) not in selected_ids:
            return "0.00"

        member_count = len(selected_ids)

        if member_count == 0:
            return "0.00"

        # Divide the full expense equally among selected members.
        share = obj.amount / Decimal(member_count)

        share = share.quantize(
            Decimal("0.01"),
            rounding=ROUND_HALF_UP,
        )

        return str(share)
